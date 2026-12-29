COUNTY LINES  /  Building data

The map shows a snapshot of the game. The 57,955,153 records include
measured and estimated buildings, generated lots and fictional locations.
Where measurements are missing, building heights use the game's floor
estimates. Coverage varies. The browser draws simplified exteriors with
procedural windows and lighting. Some custom landmarks replace ordinary
buildings. Interiors, simulation, signs and moving parts are omitted.

Data access
-----------
Browse and download individual files at
https://github.com/swaric/county-lines/tree/codex/site/atlas/cities
Download the complete website including the database at
https://github.com/swaric/county-lines/archive/refs/heads/codex/site.zip

For a smaller download, get index.bin and the relevant files from
https://swaric.github.io/county-lines/atlas/cities/
Append the filename, for example u0.bin, to this URL. See cities.js in
the website root for a working decoder.

Credits
-------
The derived building database is available under the Open Database
License (ODbL) 1.0 and its contents under the Database Contents License
(DbCL) 1.0. These notices concern the geographic database. The separate
handcrafted landmark artwork, branding, video and website code are
outside the geographic database.
https://opendatacommons.org/licenses/odbl/1-0/
https://opendatacommons.org/licenses/dbcl/1-0/

Global ML Building Footprints and US Building Footprints
© Microsoft Corporation
https://github.com/microsoft/GlobalMLBuildingFootprints
https://github.com/microsoft/USBuildingFootprints

Overture Maps Foundation release 2026-12-16.0, buildings and divisions
© OpenStreetMap contributors and © Microsoft Corporation. Height data
include public domain USGS 3DEP lidar and Esri Community Maps contributions.
Rotterdam uses OpenStreetMap via the BBBike extract of 19 December 2026.
https://overturemaps.org/
https://www.openstreetmap.org/copyright
https://www.usgs.gov/3d-elevation-program
https://download.bbbike.org/osm/bbbike/Rotterdam/

Some small-town building classifications use Overture Places under CDLA
Permissive 2.0. Some Florida Keys houses use generated sizes and shapes at
Monroe County public domain address locations via OpenAddresses and Overture.
https://cdla.dev/permissive-2-0/
https://openaddresses.io/

Generated settlement data draw on Natural Earth and GeoNames place centres.
GeoNames data adapted under Creative Commons Attribution 4.0.
https://www.naturalearthdata.com/
https://www.geonames.org/
https://creativecommons.org/licenses/by/4.0/

Format
------
All .bin files are gzip streams. Longitude increases east, latitude north.

index.bin is JSON. Each item is [stem, compressedBytes, count, bounds].
Append .bin to the stem. Bounds is a flat list of groups of four values
[west, south, east, north] in millionths of a degree.

u*.bin and w*.bin are little endian. Two unsigned 32-bit integers give
the building count n and the cell count. Each cell has three signed 32-bit
integers giving its origin longitude and latitude in millionths of a degree
and its exclusive end record number. Cells are contiguous, starting at 0.

The remaining bytes form 16 planes of n bytes each. Read byte j of record i
at offset j*n+i from the start of the planes. A record starts with six
unsigned 16-bit values giving east and north offsets from its cell origin
in millionths of a degree, width, depth and height in decimetres, and angle
counterclockwise from east in 65,536 units per turn. The last four bytes
give use, roof, material and floor count.

profiles.bin contains JSON rows [longitudeE6, latitudeE6, steps, detail].
Each step gives [firstFloor, minU, maxU, minV, maxV] in the building's
local frame in metres. Detail can include custom parts and colours.

landmarks.bin contains static exterior meshes in JSON. Each item gives
[longitude, latitude, angle, width, depth, keepOverlaps, triangles] in
degrees and metres. Each 13-number triangle has three east, north, up
vertices relative to the anchor followed by RGB bytes and an emissive flag.
