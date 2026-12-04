# SCAMMAZE

<p align="center">
  <img src="apps/game/public/assets/branding/scammaze-logo.webp" alt="SCAMMAZE" width="520" />
</p>

<p align="center"><strong>An ordinary day in Sài Gòn. A suspicious call. A choice that changes what happens next.</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Kiroween_2026-Frankenstein-E16D41?style=for-the-badge" alt="Kiroween 2026 · Frankenstein" />
  <a href="https://teehihi.github.io/scam-maze/"><img src="https://img.shields.io/badge/Knowledge_Hub-GitHub_Pages-387864?style=for-the-badge" alt="Public landing page" /></a>
  <img src="https://img.shields.io/badge/Three.js-r174-272437?style=for-the-badge" alt="Three.js r174" />
  <img src="https://img.shields.io/badge/EN_%7C_VI-Bilingual-7051AE?style=for-the-badge" alt="Available in English and Vietnamese" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/Code-MIT-CDA351?style=for-the-badge" alt="MIT source code license" /></a>
</p>

<p align="center">
  <img src="docs/assets/gameplay/chapter1-bus06.webp" alt="First-person view from a seat on Bus 06 in Chapter 1 at dusk" width="100%" />
  <br />
  <em>Chapter 1 · On the way to Chợ Lớn aboard Bus 06</em>
</p>

<p align="center">
  <a href="#about-the-game"><img src="docs/assets/buttons/v2/btn-about.png" width="31%" alt="About the game" /></a>
  <a href="#gameplay"><img src="docs/assets/buttons/v2/btn-gameplay.png" width="31%" alt="Gameplay loop" /></a>
  <a href="#scenarios"><img src="docs/assets/buttons/v2/btn-scenarios.png" width="31%" alt="Scam scenarios" /></a>
</p>
<p align="center">
  <a href="#in-game-screenshots"><img src="docs/assets/buttons/v2/btn-ui.png" width="31%" alt="Gameplay screenshots" /></a>
  <a href="#world-and-systems"><img src="docs/assets/buttons/v2/btn-worlds.png" width="31%" alt="World and systems" /></a>
  <a href="#technology"><img src="docs/assets/buttons/v2/btn-tech.png" width="31%" alt="Technology" /></a>
</p>
<p align="center">
  <a href="#controls"><img src="docs/assets/buttons/v2/btn-controls.png" width="31%" alt="Controls" /></a>
  <a href="#getting-started"><img src="docs/assets/buttons/v2/btn-quickstart.png" width="31%" alt="Local setup" /></a>
  <a href="#safety-and-ethics"><img src="docs/assets/buttons/v2/btn-safety.png" width="31%" alt="Safety and ethics" /></a>
</p>

---

## About the game

**SCAMMAZE** is a first-person 3D narrative game about recognizing scams in everyday life. Play as Alex in a fictional, Sài Gòn-inspired city. Compare what people say with what you see in the world, on your phone, and on your laptop. Your choices affect what happens and what you learn from it.

Built for **Kiroween 2026 · Frankenstein**. The [public landing page and Knowledge Hub](https://teehihi.github.io/scam-maze/) are separate from the 3D game. To play the repository build, [run the game locally](#getting-started).

## Gameplay

### Chapter 1: The Urgent Call

1. **Start at home.** New Game goes straight to Alex’s room at Sông Xanh, not through the former `/khupho` prologue. The opening notice stays up for a minimum reading window while the room and its view prepare. Continue resumes a saved Chapter 1 session in the same browser.
2. **Live the day.** Work on the thesis, use the laptop and phone in the scene, and go out through the apartment complex into the city. Conversations, time, and the route to an appointment matter.
3. **Compare what you know.** Read messages, replay calls or check records where available, examine suspicious requests, and verify them through another source. The journal connects evidence and deductions.
4. **Decide, then see the consequences.** Your reply can change what happens next, including the in-game wallet. The chapter debrief tracks choices and lessons; encounters are not stand-alone quizzes.

## Scenarios

| Playable encounter | What the player does |
| --- | --- |
| **The Urgent Call** · Chapter 1 | Question a bank-security claim using the in-game phone and laptop. A follow-up can look like the fix; compare its claims with information obtained independently. |
| **Cô Ba at Chợ Bình Tây** · Chapter 1 | Travel to the appointment by Bus 06 or the available street routes. The conversation depends on timing and whether an appointment was rescheduled. |
| **Phin Nhỏ** · Optional, near the Chợ Lớn bus stop | Order from the cart, open Bank on Alex’s phone and scan the placard in the simulated camera. Compare the recipient with the name on the sign. Asking first or paying first changes what happens to Alex’s cash. |

The game supports English and Vietnamese UI and subtitles; voice coverage varies by scene and language. The [product notes](docs/product/PRODUCT_POSITIONING.md) also describe future scam scenarios, not additional released chapters.

## In-game screenshots

Captured from the playable chapter through New Game or Continue, not from a model viewer, UI fixture, or free camera. These are separate play sessions across recent builds.

| 01 · New Game | 02 · Alex’s room, Sông Xanh |
| :---: | :---: |
| ![The real New Game opening notice](docs/assets/gameplay/new-game-opening.webp) | ![First-person view of Alex’s room with the thesis task visible in the HUD](docs/assets/gameplay/chapter1-room.webp) |
| The opening notice before the chapter begins. | Back in the room with the thesis objective on screen. |

**03 · Ride Bus 06.** The banner at the top is the view from inside the bus during Chapter 1.

| 04 · Route planning with Map M | 05 · Phin Nhỏ |
| :---: | :---: |
| ![The live city map with a player-selected route near the Chợ Lớn stop](docs/assets/gameplay/chapter1-map-route.webp) | ![The full Phin Nhỏ cart across the sidewalk near the Chợ Lớn bus shelter in the rain](docs/assets/gameplay/phin-nho-wide.webp) |
| A route pinned near the market area. | The full coffee cart between the bus shelter and the market. |

The bus and map images are player captures cropped to remove browser chrome. The Phin Nhỏ view was captured after Continue, from farther back to show the full cart. Payment details are obscured in the screenshot.

### Places to explore

These are location views rendered by the game. They are separate from the Chapter 1 playthrough above.

| Sông Xanh lobby | Sông Xanh pool |
| :---: | :---: |
| ![The indoor lobby at Sông Xanh](docs/assets/gameplay/song-xanh-lobby.webp) | ![The outdoor pool beside the residential towers](docs/assets/gameplay/song-xanh-pool.webp) |
| Main entrance and apartment lift access. | Outdoor pool and landscaped courtyard in daylight. |

| Light Garden at night | Pechonimex station |
| :---: | :---: |
| ![An overview of the illuminated Sông Xanh Light Garden at night](docs/assets/gameplay/song-xanh-light-garden.webp) | ![Pechonimex fuel station along Đường 3/2](docs/assets/gameplay/pechonimex-station.webp) |
| A scenic overview of the court after dark. | The station and its pumps on the city exploration route. |

## World and systems

| System | How it appears in play |
| --- | --- |
| **Sông Xanh** | Alex’s room, accessible interiors, elevator travel, courtyard, pool and light garden. |
| **The streets** | First-person exploration past townhouses and shops; pedestrians, traffic lights, scooters, cars and city buses. |
| **Chợ Lớn** | The Bus 06 stop, Phin Nhỏ, and Cô Ba’s stall inside Chợ Bình Tây. |
| **Navigation and clock** | A minimap, expandable city map with routes and pins, time of day, and weather. The map is available in the normal story flow, not just the debug menu. |
| **Devices and decisions** | Calls, messages, laptop workflows, evidence, simulated payments and consequences in the HUD. A carried phone can use a 3D model with a 2D fallback. |
| **City stops** | VinFast showroom and Pechonimex complement the story route as additional explorable locations; they are not required chapters. |

## Controls

| Key | In Chapter 1 |
| --- | --- |
| `W` `A` `S` `D` + mouse | Move and look around |
| `E` | Interact with the object or person in front of you |
| `P` | Take out or stow the phone |
| `M` | Open the city map outdoors; scroll to zoom and select a destination for directions |
| `R` | Open the radio picker when available |
| `1`–`3` | Pick a numbered dialogue option when shown |
| `Esc` | Close the active overlay or pause the game |

Vehicle, call, and laptop controls are shown in context.

## Getting started

Use **Node.js 22.12+** and **pnpm 10.26.0** (the workspace pin). CI uses Node.js 24. A desktop browser with WebGL2, a keyboard, and a mouse is recommended for the 3D game. No API key is required for the core local game.

```bash
git clone https://github.com/teehihi/scam-maze.git
cd scam-maze
pnpm install
pnpm dev:game
```

Open **http://localhost:5174/** and choose **New Game**. Use a separate terminal for `pnpm dev:landing` if you want the landing page (Vite defaults to port **5173**).

| Where | What it is |
| --- | --- |
| `/` in the game app | Main menu → New Game or Continue. Start here for the story. |
| `/saigon` | Standalone city exploration, separate from the story save flow. |
| `/khupho`, `/roomv2`, `/testbus`, `/testmove` | Standalone prototypes and test scenes, not the current opening sequence. |
| `/ueh`, `/hue`, `/mientay` | Separate world previews, loaded on demand rather than during Chapter 1. |

### Checks and production builds

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @scammaze/game preview
```

`pnpm build:game` and `pnpm build:landing` build the apps individually. Output is in `apps/game/dist` and `apps/landing/dist`. The repository’s [Pages workflow](.github/workflows/deploy.yml) publishes **only the landing app**. For hardware measurements and reproducible browser benchmarks, see the [phased benchmark guide](docs/performance/PHASED_BENCHMARK.md) and [main-flow verification notes](docs/performance/MAIN_FLOW_VERIFICATION.md).

## Technology

| Area | Main tools and open-source libraries |
| --- | --- |
| Frontend | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, Lucide React |
| 3D | Three.js r174, React Three Fiber 9, Drei 10; WebGL for normal play |
| Assets and rendering | glTF/GLB, glTF Transform, Meshoptimizer, sharp, postprocessing, N8AO |
| Localization and audio | i18next, react-i18next, Web Audio and HTML audio |
| Gameplay and saves | Client-side TypeScript scenario logic and browser-local saves |
| Verification | Vitest, Testing Library, TypeScript checks, GitHub Actions; Playwright benchmark scripts |

WebGPU work is a [separate renderer pilot](docs/rendering/SONG_XANH_RENDERER_PILOT.md), not a requirement for Chapter 1 or a claim that WebGPU is faster across the city.

```text
apps/game/               3D game, narrative runtime, worlds, models and audio
apps/landing/            Public portal and Knowledge Hub
packages/shared-types/   Shared TypeScript contracts
docs/                    Gameplay, rendering, benchmarks, and asset records
.kiro/                   Specs, steering, task agents, skills, and validation hooks
```

### AI and development tooling

**Kiro** supports spec-driven development, repository steering, and validation hooks; see [the checked-in workflow](.kiro/steering/kiro-workflow.md), the [scenario validation hook](.kiro/hooks/scenario-change-validation.json), and [gameplay QA tasks](.kiro/specs/gameplay-qa-automation/tasks.md). **OpenAI ChatGPT and Codex** assisted with development, debugging, tests and documentation. These are development tools, not a runtime requirement: the game’s decisions and outcomes are authored and deterministic. The screenshots above are game captures, not AI-generated illustrations.

## Assets and credits

| Included assets | Inventory and attribution |
| --- | --- |
| City and environment | Sky dome, Calipo’s city packs, and Poly Haven surfaces; see [Third-party notices](THIRD_PARTY_NOTICES.md). |
| Vehicles, buildings and characters | Runtime models and textures under [Saigon assets](apps/game/public/assets/saigon/), with [asset records](docs/assets/) and [third-party notices](THIRD_PARTY_NOTICES.md). |
| Phin Nhỏ | Coffee cart, vendor, signage and cups; see [encounter notes](docs/gameplay/STREET_COFFEE_CART.md) and [asset credits](apps/game/public/assets/saigon/encounters/COFFEE_CART_CREDITS.md). |
| Fonts and icons | [Font and icon attributions](THIRD_PARTY_NOTICES.md#4-typography--fonts). |
| Music and voice | Men Le’s “Trick or Trust,” “Welcome to the SCAMMAZE,” and “Blue Hours”; “Nước Hoa” by Nart, Diizy, Lay, with Kiper T among the credited performers; “Ba Tri Nghệ” by Low and Nart (Gecko Mob). See the [soundtrack list](docs/architecture/SOUNDTRACK.md) for full credits and track sources. Chapter voice coverage varies by scene and language. |

The source code is [MIT-licensed](LICENSE). Music, third-party art, models, fonts, and other non-code assets retain their own terms. The MIT license does not grant rights to redistribute those assets independently.

## Safety and ethics

The story is fiction; the warning signs are real. Play with the supplied in-game data. Never enter real credentials, verification codes, or financial information. The game does not initiate a real money transfer. The goal is to practice checking identities, comparing evidence, and verifying requests independently before acting.
