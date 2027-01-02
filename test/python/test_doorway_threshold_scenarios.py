# SPDX-License-Identifier: Apache-2.0
"""Python conformance tests for the doorway and threshold scenarios (specs #222)."""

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
SCENARIOS = {
    'walk-hallway-coaming-step-over': ('0.10.0', None),
    'walk-hallway-threshold-5cm': ('0.11.0', None),
    'walk-hallway-threshold-15cm': ('0.12.0', None),
    'walk-hallway-doorway-90cm': ('0.13.0', 0.9),
    'walk-hallway-doorway-80cm': ('0.14.0', 0.8),
    'walk-hallway-watertight-doorway': ('0.15.0', 0.8),
}


def load(path: Path):
    return json.loads(path.read_text(encoding='utf-8'))


class DoorwayThresholdScenarioTests(unittest.TestCase):
    def test_parameter_cases_resolve(self):
        for sid in SCENARIOS:
            directory = ROOT / 'specs' / 'scenarios' / sid
            params = load(directory / 'parameters.json')
            cases = load(directory / 'parameter-cases.json')
            self.assertEqual(reference_errors(params), [], sid)
            for case in cases['cases']:
                with self.subTest(sid, case=case['name']):
                    if case['expect'].get('error'):
                        with self.assertRaises(ScenarioParameterError) as ctx:
                            resolve(params, case['inputs'])
                        self.assertEqual(ctx.exception.status, 'ERROR')
                    else:
                        got = resolve(params, case['inputs'])
                        self.assertEqual(got['limits'], case['expect']['limits'])
                        self.assertEqual(got['preconditions'], case['expect']['preconditions'])

    def test_read_inputs_from_pinned_world_fixtures(self):
        robots = {
            'humanoid': {'dimensions': {'width': {'value': 0.52, 'unit': 'm'}}, 'class': 'humanoid'},
            'quadruped': {'dimensions': {'width': {'value': 0.282, 'unit': 'm'}}, 'class': 'quadruped'},
        }
        config = {'locomotion': {'fall_base_height': {'value': 0.5, 'unit': 'm'}}}
        for sid, (version, jambs) in SCENARIOS.items():
            params = load(ROOT / 'specs' / 'scenarios' / sid / 'parameters.json')
            world = load(ROOT / 'test' / 'fixtures' / 'worlds' / f'hallway-open-{version}.world.json')
            self.assertEqual(world['content_version'], params['world']['content_version'])
            for robot in robots.values():
                with self.subTest(sid, robot=robot['class']):
                    raw = read_inputs(params, {'world': world, 'robot': robot, 'configuration': config})
                    got = resolve(params, raw)
                    self.assertEqual(got['inputs']['route_length'], 5.5)
                    self.assertEqual(got['limits']['time_limit'], 49.0)
                    self.assertTrue(got['preconditions']['fits_width'])
            if jambs is not None:
                self.assertEqual(params['parameters']['doorway_clear_width']['value'], jambs)

    def test_reference_errors_for_bad_limits(self):
        for sid in SCENARIOS:
            params = load(ROOT / 'specs' / 'scenarios' / sid / 'parameters.json')
            bad = copy.deepcopy(params)
            bad['checks'][0]['limit'] = 'nope'
            self.assertTrue(any('names no limit: nope' in e for e in reference_errors(bad)), sid)


if __name__ == '__main__':
    unittest.main()
