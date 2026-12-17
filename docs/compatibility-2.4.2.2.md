# World of Tanks 2.4.2.2 compatibility

Hangar Carousel Plus 0.8.23 targets Wargaming EU 2.4.2.2 #1018
(client 2683203, overrides 2683553).

The standard hangar, Comp7, Comp7 Light, Frontline, Last Stand and
vehicle tooltip scripts changed since 2.4.2.1. The Fun Random script
and tooltip stylesheet retain their previous hashes. The build checks
all eight inputs and applies the existing patches to the current client.
This client has no Black Signal hangar.

All ten guarded Python API fingerprints match 2.4.2.1. Existing settings
and last-played data use the same format.

Build with `tools/build.ps1 -GameRoot '<WoT root>'`.
