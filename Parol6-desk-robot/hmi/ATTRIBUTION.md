# Attribution

## Robot model

The 3D model shown in the HMI is derived from the PAROL6 robot description:

PAROL6 robot model by Source Robotics, https://github.com/Source-Robotics/robot_descriptions,
licensed under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.
Changes: meshes decimated to about 20k faces per link and converted to meshopt-compressed
glTF (GLB) by the `build_model.py` tool of the PAROL6 manual (Source-Robotics/PAROL-docs);
served unchanged by this HMI.

## Software

- `parol6` Python API: PCrnjak/PAROL6-python-API (see its LICENSE).
- The jog interaction ideas (zoom-adaptive steps, lease, status footer) were informed by
  Waldo Commander by Jake Jepson (Apache-2.0). No code was copied.
