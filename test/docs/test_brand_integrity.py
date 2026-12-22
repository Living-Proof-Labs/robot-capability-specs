# SPDX-License-Identifier: Apache-2.0
"""A modified upstream stylesheet must never reach the rendered manual."""
import importlib.util
from io import BytesIO
from pathlib import Path
import re

import pytest


ROOT = Path(__file__).resolve().parents[2]


def load_manual():
    path = ROOT / 'tooling/manual.py'
    spec = importlib.util.spec_from_file_location('manual', path)
    manual = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(manual)
    return manual


def test_workflow_stages_the_pinned_brand_release():
    manual = load_manual()
    workflow = (ROOT / '.github/workflows/verify.yml').read_text(encoding='utf-8')
    repository = re.escape(manual.BRAND_METADATA['repository'])
    pins = re.findall(
        rf'^\s*uses: {repository}@([0-9a-f]{{40}})\s*#\s*(v\S+)[ \t]*$',
        workflow,
        re.MULTILINE,
    )
    assert pins == [(manual.BRAND_METADATA['commit'], manual.BRAND_METADATA['version'])]


def test_rejects_brand_checksum_mismatch(monkeypatch, tmp_path):
    manual = load_manual()
    monkeypatch.setattr(manual, 'SOURCE', tmp_path)
    monkeypatch.setattr(manual, 'OUT', tmp_path / 'out')
    monkeypatch.setattr(manual, 'urlopen', lambda *args, **kwargs: BytesIO(b'tampered CSS'))
    with pytest.raises(ValueError, match='Docs brand checksum mismatch'):
        manual.stage_brand()
    assert not (tmp_path / 'assets/brand.css').exists()
