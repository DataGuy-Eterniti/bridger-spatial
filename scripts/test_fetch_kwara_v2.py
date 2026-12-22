import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

module_path=Path(__file__).resolve().parent/"fetch_kwara_v2.py"
spec=importlib.util.spec_from_file_location("fetch_kwara_v2",module_path)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def p(x,y): return {"lon":x,"lat":y}
def fixture():
    a,b,c,d=(4.0,8.0),(5.0,8.0),(5.0,9.0),(4.0,9.0)
    relation={"type":"relation","id":1,"tags":{"ISO3166-2":"NG-KW","name":"Test boundary"},
      "members":[{"type":"way","role":"outer","geometry":[p(*a),p(*b),p(*c)]},
                 {"type":"way","role":"outer","geometry":[p(*a),p(*d),p(*c)]}]}
    road=lambda n,ids,points:{"type":"way","id":n,"tags":{"highway":"primary","name":"Test road"},"nodes":ids,"geometry":[p(*xy) for xy in points]}
    return {"osm3s":{"timestamp_osm_base":"2026-01-01T00:00:00Z"},"elements":[relation,
       road(2,[1,2,3],[(4.2,8.2),(4.3,8.3),(4.4,8.4)]),
       road(3,[2,4],[(4.3,8.3),(4.5,8.3)]),
       {"type":"node","id":5,**p(4.5,8.4),"tags":{"highway":"mini_roundabout"}},
       {"type":"node","id":6,**p(4.4,8.4),"tags":{"place":"town","name":"Test town"}}]}

class InventoryTests(unittest.TestCase):
    def test_real_geometry_processing_on_synthetic_fixture(self):
        result=m.build(fixture())
        self.assertEqual(len(result["roads"]["features"]),2)
        self.assertEqual(len(result["roundabouts"]["features"]),1)
        self.assertEqual(len(result["junctions"]["features"]),1)
        self.assertEqual(result["junctions"]["features"][0]["properties"]["degree"],3)
        ring=result["boundary"]["features"][0]["geometry"]["coordinates"][0][0]
        self.assertEqual(ring[0],ring[-1])
    def test_incomplete_boundary_rejected(self):
        raw=fixture()
        raw["elements"][0]["members"].pop()
        with self.assertRaises(ValueError): m.build(raw)
    def test_no_boundary_rejected(self):
        raw=fixture();raw["elements"].pop(0)
        with self.assertRaises(ValueError): m.build(raw)
    def test_invalid_coordinate_rejected(self):
        raw=fixture();raw["elements"][-1]["lat"]=999
        with self.assertRaises(ValueError): m.build(raw)
    def test_manifest_hashes_and_counts(self):
        raw=fixture();result=m.build(raw)
        with tempfile.TemporaryDirectory() as td:
            path=Path(td);manifest=m.write_inventory(path,raw,result)
            for key in m.KEYS:
                f=path/(key+".geojson")
                self.assertEqual(manifest["sha256"][f.name],m.hashlib.sha256(f.read_bytes()).hexdigest())
                self.assertEqual(manifest["counts"][key],len(json.loads(f.read_text())["features"]))

if __name__=="__main__": unittest.main()
