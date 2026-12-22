import json, hashlib, tempfile, unittest
from pathlib import Path
import fetch_kwara_v3 as m

class ImportTests(unittest.TestCase):
    def test_roundabouts(self):
        raw={"elements":[{"type":"node","id":1,"lat":8.48,"lon":4.55,"tags":{"highway":"mini_roundabout"}},{"type":"node","id":2,"lat":8.5,"lon":4.6,"tags":{"highway":"traffic_signals"}}]}
        self.assertEqual(len(m.osm_features("roundabouts",raw)["features"]),1)
    def test_incomplete(self):
        for raw in ({"remark":"timeout","elements":[]},{"elements":[]}):
            with self.assertRaises(ValueError):m.osm_features("roundabouts",raw)
    def test_boundary_selection(self):
        meta={"boundaryISO":"NGA","boundaryType":"ADM1","boundaryLicense":"fixture license"}
        geom={"type":"Polygon","coordinates":[[[4,8],[5,8],[5,9],[4,8]]]}
        raw={"features":[{"geometry":geom,"properties":{"shapeName":"Kwara"}},{"geometry":geom,"properties":{"shapeName":"Other"}}]}
        out=m.geo_boundary(meta,raw)
        self.assertEqual(out["features"][0]["properties"]["source"],"geoBoundaries gbOpen")
        self.assertEqual(out["features"][0]["geometry"],geom)
        with self.assertRaises(ValueError):m.geo_boundary(meta,{"features":[]})
    def test_incremental_publish(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            data=m.core.fc([m.core.feature("Point",[4.55,8.5],{})])
            info={"source":"OpenStreetMap","license":"ODbL 1.0"}
            m.publish(root,"towns",data,info);m.publish(root,"roundabouts",data,info)
            man=json.loads((root/"manifest.json").read_text())
            self.assertEqual(set(man["layers"]),{"towns","roundabouts"})
            for entry in man["layers"].values():
                self.assertEqual(hashlib.sha256((root/entry["file"]).read_bytes()).hexdigest(),entry["sha256"])
    def test_old_manifest_migration(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);data=m.core.fc([m.core.feature("Point",[4.55,8.5],{})])
            raw=json.dumps(data).encode();(root/"towns.geojson").write_bytes(raw)
            (root/"manifest.json").write_text(json.dumps({"schema":1,"source":"OpenStreetMap","region":"NG-KW","counts":{"towns":1},"sha256":{"towns.geojson":hashlib.sha256(raw).hexdigest()}}))
            m.publish(root,"roundabouts",data,{"source":"OpenStreetMap","license":"ODbL 1.0"})
            self.assertEqual(set(json.loads((root/"manifest.json").read_text())["layers"]),{"towns","roundabouts"})
if __name__=="__main__":unittest.main()
