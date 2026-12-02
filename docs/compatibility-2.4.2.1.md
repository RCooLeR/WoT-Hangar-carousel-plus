# World of Tanks 2.4.2.1 compatibility

HCP 0.8.21 targets Wargaming EU 2.4.2.1 #1011 (client 2672068,
overrides 2672188). Native carousel and tooltip bundles are rebuilt from
the installed client using exact resource hashes and replacement counts.

The client adds `FILTER_KEYS.FREE_XP_RESERVE` to the filter provider's native
special section. HCP delegates native mapping generation to the provider,
so its existing row and lifecycle hooks need no runtime changes. The other
nine guarded Python API fingerprints are unchanged from 2.4.2.0.

The standard, Comp7, Comp7 Light, Frontline, Fun Random and Last Stand
carousels are included. Black Signal resources remain absent from this
client and are not packaged. Existing configuration is preserved.

Build with `tools/build.ps1 -GameRoot '<WoT root>'`.
