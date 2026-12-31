# Living Proof Scenario Parameters

A dependency-free Python reference resolver for the Living Proof Scenario
Parameters contract. It resolves declarative scenario inputs and computes route
geometry without requiring a robot, simulator, or network at runtime.

```python
from livingproof_scenario_parameters import distance_to_route, resolve_input
```

The installed package version follows the exact catalog release tag. Install
the wheel or source archive from a verified
[robot capability specifications release](https://github.com/Living-Proof-Labs/robot-capability-specs/releases).
The Python code is available under Apache-2.0; a copy of the license is included
in both distributions.

The canonical scenario JSON files and robot contract schemas travel with the
package. Read them from an installed wheel or source distribution without a
repository checkout (relative `$ref` links between robot schemas resolve as
siblings inside `robots/`):

```python
from importlib.resources import files

package_files = files("livingproof_scenario_parameters")
scenario = package_files.joinpath("scenarios", "walk-hallway", "description.json")
description_bytes = scenario.read_bytes()

robot_manifest_schema = package_files.joinpath("robots", "robot-manifest.schema.json")
schema_bytes = robot_manifest_schema.read_bytes()
```
