import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import h5py

from backend.datasets import load_modality, positions, source_key
from backend.registry import AnalysisError, FACTS, SPECS, register_local
from scripts.import_data import register, retire, safe_h5ad
from tests.test_epigenomic import write_counts


class LocalImportTests(unittest.TestCase):
    def test_registered_local_source_and_retirement(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            source = root/"counts.h5ad"
            write_counts(source)
            manifest = root/"manifest.json"
            manifest.write_text(json.dumps({"id": "local-assay", "name": ["Test ATAC", "测试 ATAC"], "modalities": [
                {"id": "ATAC", "type": "atac", "file": source.name, "input_state": "peak_counts_before_tfidf"}]}))
            raw = root/"raw"
            self.assertEqual(register(manifest, raw)["count"], 60)
            with self.assertRaises(ValueError):
                register(manifest, raw)
            pair = json.loads(manifest.read_text(encoding="utf8"))
            pair["id"] = "local-pair"
            pair["modalities"].append({"id":"RNA", "type":"rna", "file":source.name, "input_state":"count_like_before_total_log"})
            manifest.write_text(json.dumps(pair), encoding="utf8")
            self.assertEqual(register(manifest, raw)["dimensions"], {"ATAC":48,"RNA":48})
            with patch.dict(SPECS), patch.dict(FACTS):
                register_local(raw)
                key = source_key("local-assay", raw)
                self.assertEqual(load_modality(key, "ATAC").ids, positions(key).ids)
                self.assertTrue(SPECS["local-assay"]["local"])
                pair_key = source_key("local-pair", raw)
                self.assertEqual(load_modality(pair_key, "ATAC").ids, load_modality(pair_key, "RNA").ids)
            archived = retire("local-assay", raw)
            self.assertTrue((archived/"modality-0.h5ad").is_file())
            self.assertFalse((raw/"local/local-assay").exists())

    def test_invalid_container_link_destination_and_alignment(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            wrong = root/"invalid.h5ad"
            wrong.write_bytes(b"not a matrix")
            with self.assertRaises(ValueError):
                safe_h5ad(wrong)
            external = root/"external.h5ad"
            with h5py.File(external, "w") as file:
                file["X"] = h5py.ExternalLink("missing.h5ad", "X")
            with self.assertRaises(ValueError):
                safe_h5ad(external)
            for name in ("a.h5ad", "b.h5ad"):
                write_counts(root/name)
            with h5py.File(root/"b.h5ad", "r+") as file:
                file["obsm/spatial"][0,1] = -200
            items = [{"id": mode,"type": "atac", "file": name, "input_state": "peak_counts_before_tfidf"}
                     for mode, name in (("ATAC-A", "a.h5ad"), ("ATAC-B", "b.h5ad"))]
            manifest = root/"manifest.json"
            manifest.write_text(json.dumps({"id":"local-mismatch", "name":"Invalid fixture", "modalities":items}))
            with self.assertRaises(AnalysisError) as error:
                register(manifest, root/"raw")
            self.assertEqual(error.exception.code, "position_mismatch")
            self.assertEqual(list((root/"raw/local").iterdir()), [])
            manifest.write_text(json.dumps({"id":"local-../bad", "name":"Unsafe fixture", "modalities":items}))
            with self.assertRaises(ValueError):
                register(manifest, root/"raw")
