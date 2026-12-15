"""
Builds src/lib/geo/zip-centroids.json (ZIP code -> [latitude, longitude]) from
the Census Bureau's ZCTA gazetteer, for "players near me" distances.

  curl -LO https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_zcta_national.zip
  unzip 2023_Gaz_zcta_national.zip
  python3 scripts/build-zip-centroids.py 2023_Gaz_zcta_national.txt src/lib/geo/zip-centroids.json
"""

import json
import re
import sys

src, out = sys.argv[1], sys.argv[2]
data = {}
with open(src) as f:
    next(f)  # header
    for line in f:
        parts = line.split()
        if len(parts) < 7:
            continue
        zip_code, lat, lng = parts[0], float(parts[5]), float(parts[6])
        if not re.fullmatch(r"\d{5}", zip_code):
            continue
        # Three decimals is about 100 m: plenty for "about 4 miles away".
        data[zip_code] = [round(lat, 3), round(lng, 3)]
with open(out, "w") as f:
    json.dump(data, f, separators=(",", ":"), sort_keys=True)
print(len(data))
