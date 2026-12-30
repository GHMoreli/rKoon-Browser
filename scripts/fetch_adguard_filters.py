import datetime
import json
import os
import re
import requests

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(REPO, "assets", "adguard-filters.json")

SOURCES = [
    ("AdGuard DNS Filter", "https://adguardteam.github.io/AdGuardSDNSFilter/Filters/filter.txt"),
    ("AdGuard Tracking Protection", "https://filters.adtidy.org/extension/firefox/filters/3.txt"),
]

DOMAIN_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
ABP_DOMAIN_RE = re.compile(r"^(@@)?\|\|([a-z0-9.-]+)\^?(?:\$([^$]*))?$")
HOSTS_RE = re.compile(r"^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([a-z0-9.-]+)$")


def parse_line(line):
    s = line.strip()
    if not s or s.startswith(("!", "[", "#")):
        return None
    # Skip cosmetic / JS / regex rules
    if any(tok in s for tok in ("##", "#@#", "#?#", "#%#", "$$", "/")):
        return None

    m = ABP_DOMAIN_RE.match(s)
    if m:
        is_exc = bool(m.group(1))
        dom = m.group(2).lower().strip(".")
        mods = (m.group(3) or "").lower()
        # Skip domain-scoped rules with domain= or complex modifiers
        if "domain=" in mods or "badfilter" in mods or "replace=" in mods or "redirect=" in mods:
            return None
        if DOMAIN_RE.match(dom):
            return (is_exc, dom)
        return None

    m2 = HOSTS_RE.match(s)
    if m2:
        dom = m2.group(1).lower().strip(".")
        if dom not in ("localhost", "localhost.localdomain") and DOMAIN_RE.match(dom):
            return (False, dom)
    return None


def main():
    blocked = set()
    exceptions = set()
    source_stats = []

    for name, url in SOURCES:
        print(f"Downloading {name}: {url} ...")
        r = requests.get(url, timeout=45)
        r.raise_for_status()
        b_before, e_before = len(blocked), len(exceptions)
        for line in r.text.splitlines():
            parsed = parse_line(line)
            if not parsed:
                continue
            is_exc, dom = parsed
            if is_exc:
                exceptions.add(dom)
            else:
                blocked.add(dom)
        source_stats.append({
            "name": name,
            "url": url,
            "domainsAdded": len(blocked) - b_before,
            "exceptionsAdded": len(exceptions) - e_before,
        })
        print(f"  +{len(blocked) - b_before} domains, +{len(exceptions) - e_before} exceptions")

    # Remove direct exact overlaps that are explicitly whitelisted
    payload = {
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "sources": source_stats,
        "blockedCount": len(blocked),
        "exceptionCount": len(exceptions),
        "domains": sorted(blocked),
        "exceptions": sorted(exceptions),
    }
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(f"Saved {OUT_PATH}: {len(blocked)} domains, {len(exceptions)} exceptions ({os.path.getsize(OUT_PATH)/(1024**2):.2f} MB)")


if __name__ == "__main__":
    main()
