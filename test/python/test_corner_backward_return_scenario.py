# SPDX-License-Identifier: Apache-2.0
"""Python conformance tests for walk-corner-backward-return 0.1.0 (specs #67)."""

import copy
import json
import unittest
from pathlib import Path

from livingproof_scenario_parameters import (
    ScenarioParameterError,
    read_inputs,
    reference_errors,
    resolve,
)

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'specs' / 'scenarios' / 'walk-corner-backward-return'
WORLD_PATH = ROOT / 'test' / 'fixtures' / 'worlds' / 'hallway-corner-0.3.0.world.json'


def load(path: Path):
    return json.loads(path.read_text(encoding='utf-8'))


class CornerBackwardReturnScenarioTests(unittest.TestCase):
    def test_parameter_cases_resolve(self):
        params = load(DIR / 'parameters.json')
        cases = load(DIR / 'parameter-cases.json')
        self.assertEqual(reference_errors(params), [])
        for case in cases['cases']:
            with self.subTest(case['name']):
                if case['expect'].get('error'):
                    with self.assertRaises(ScenarioParameterError) as ctx:
                        resolve(params, case['inputs'])
                    self.assertEqual(ctx.exception.status, 'ERROR')
                else:
                    got = resolve(params, case['inputs'])
                    self.assertEqual(got['limits'], case['expect']['limits'])
                    self.assertEqual(got['preconditions'], case['expect']['preconditions'])

    def test_read_inputs_from_hallway_corner(self):
        params = load(DIR / 'parameters.json')
        world = load(WORLD_PATH)
        robot = {'dimensions': {'width': {'value': 0.52, 'unit': 'm'}}, 'class': 'humanoid'}
        config = {'locomotion': {'fall_base_height': {'value': 0.5, 'unit': 'm'}}}
        raw = read_inputs(params, {'world': world, 'robot': robot, 'configuration': config})
        got = resolve(params, raw)
        self.assertEqual(got['inputs']['route_length'], 5.5)
        self.assertEqual(got['limits']['time_limit'], 54.0)
        self.assertEqual(got['limits']['lateral_limit'], 0.49)
        self.assertEqual(got['limits']['heading_tolerance_deg'], 30)
        self.assertEqual(got['limits']['bend_heading_tolerance_deg'], 120)
        self.assertEqual(got['limits']['min_backward_fraction'], 0.8)
        self.assertEqual(got['limits']['movement_deadband'], 0.005)
        self.assertTrue(got['preconditions']['fits_width'])

    def test_reference_errors_for_v02_fields(self):
        params = load(DIR / 'parameters.json')

        bad_region = copy.deepcopy(params)
        bad_region['regions']['far-region']['y'] = [3.0, 1.5]
        self.assertTrue(any('invalid axis-aligned bounds' in e for e in reference_errors(bad_region)))

        missing_region = copy.deepcopy(params)
        missing_region['phases'][0]['region'] = 'nowhere'
        self.assertTrue(any('names no region: nowhere' in e for e in reference_errors(missing_region)))

        missing_heading_limit = copy.deepcopy(params)
        missing_heading_limit['phases'][3]['heading_tolerance_limit'] = 'missing_heading_tol'
        self.assertTrue(
            any('names no limit: missing_heading_tol' in e for e in reference_errors(missing_heading_limit))
        )

        dup_phase = copy.deepcopy(params)
        dup_phase['phases'][1]['id'] = 'outbound-corner'
        self.assertTrue(any('id is duplicated: outbound-corner' in e for e in reference_errors(dup_phase)))

        missing_phase = copy.deepcopy(params)
        missing_phase['checks'][1]['phase'] = 'nope'
        self.assertTrue(any('names no phase: nope' in e for e in reference_errors(missing_phase)))


if __name__ == '__main__':
    unittest.main()
