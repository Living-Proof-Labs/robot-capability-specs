# SPDX-License-Identifier: Apache-2.0
"""Python parity and conformance for Phase B stairs, ramps, and uneven floor scenarios (specs #224)."""
import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'python'))

from livingproof_scenario_parameters import (  # noqa: E402
    ScenarioParameterError, read_inputs, reference_errors, resolve,
)

SCENARIOS = {
    'climb-stairs-straight': ('stairs-straight', '0.1.0', 5.5, 49.0),
    'descend-stairs-straight': ('stairs-straight', '0.1.0', 5.5, 49.0),
    'walk-ramp-ada-incline': ('ramp-ada', '0.1.0', 7.5, 65.0),
    'walk-ramp-ada-decline': ('ramp-ada', '0.1.0', 7.5, 65.0),
    'walk-ramp-industrial-incline': ('ramp-industrial', '0.1.0', 7.5, 65.0),
    'hold-ramp-industrial-slope': ('ramp-industrial', '0.1.0', 7.5, 70.0),
    'walk-floor-uneven': ('floor-uneven', '0.1.0', 5.5, 49.0),
}


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


class StairsRampsUnevenScenariosTest(unittest.TestCase):
    def test_parameter_cases_match_js(self):
        for sid in SCENARIOS:
            base = ROOT / 'specs' / 'scenarios' / sid
            params = load(base / 'parameters.json')
            cases = load(base / 'parameter-cases.json')['cases']
            self.assertEqual(reference_errors(params), [], sid)
            for case in cases:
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
        for sid, (wid, ver, route_len, time_limit) in SCENARIOS.items():
            params = load(ROOT / 'specs' / 'scenarios' / sid / 'parameters.json')
            world = load(ROOT / 'test' / 'fixtures' / 'worlds' / f'{wid}-{ver}.world.json')
            self.assertEqual(world['id'], params['world']['id'])
            self.assertEqual(world['content_version'], params['world']['content_version'])
            for robot in robots.values():
                with self.subTest(sid, robot=robot['class']):
                    raw = read_inputs(params, {'world': world, 'robot': robot, 'configuration': config})
                    got = resolve(params, raw)
                    self.assertAlmostEqual(got['inputs']['route_length'], route_len, places=12)
                    self.assertEqual(got['limits']['time_limit'], time_limit)
                    self.assertTrue(got['preconditions']['fits_width'])

    def test_reference_errors_for_bad_limits(self):
        for sid in SCENARIOS:
            params = load(ROOT / 'specs' / 'scenarios' / sid / 'parameters.json')
            bad = copy.deepcopy(params)
            bad['checks'][0]['limit'] = 'nope'
            self.assertTrue(any('names no limit: nope' in e for e in reference_errors(bad)), sid)


if __name__ == '__main__':
    unittest.main()
