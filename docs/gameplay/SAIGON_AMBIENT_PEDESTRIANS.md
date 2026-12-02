# Saigon ambient pedestrians

The same city population runs outdoors in Chapter 1 and on `/saigon`. Watch the two pedestrians on the east sidewalk just south of the Lý Thái Tổ origin bus shelter. In dry weather, they face one another through short periods of conversation, then idle. On heavy rain or established drizzle, look for them to jog to distinct positions under the shelter instead of stepping into the bus lane. They wait there until the rain has faded, then return on foot. Generated sidewalk pedestrians can choose rendered awnings where the pavement and colliders allow a clear route.

## Reproduce and check

1. Run `pnpm dev:game` from the repository root.
2. Open `http://127.0.0.1:5174/saigon?debug=1&weather=clear&t=4.25,-7.25&yaw=2.55&hour=11`.
3. Find the dry pair just south of Trạm Lý Thái Tổ. Turn toward the stop, select monsoon weather in the debug controls (or press `4` in the focused game), and watch for their reaction. Select clear weather again (`1`) and observe the return after the rain fades.
4. Repeat outdoors in the Chapter 1 main flow and make sure Bus 06, street crossings, shop vendors and scripted mission characters behave as before.

The browser exposes counters at `window.__saigonEngine.cityPedestrianBehavior`. The city planner uses actual **rain intensity**, not the wetness of the ground. Light, temporary dips do not reset the response. Only background actors are eligible. A resident already crossing must finish the existing crossing. An unoccupied slot under a roof is used only if sampled steps stay on the sidewalk and clear its colliders; a crowd that cannot safely reach cover keeps its old behavior. The simulation is local and bounded, checks at most six eligible residents per planning step, reuses the existing TrafficManager, and does not increase population or skinned model budgets. This is not a system for opening doors or entering shops.

For new animated NPC models, supply a skinned rig plus stationary `Idle` and `Walk` clips (or a compatible rig for the existing retargeter). `Jog`/`Run` and `Talk`/`Talking` clips are optional. The local asset manifest should be updated with the verified redistribution permissions before any third-party GLB is included in a public branch. Pose-only models are not suitable substitutes for pedestrians that move to cover.

Unit and integration tests:
```sh
pnpm --filter @scammaze/game test cityAmbientBehavior cityAmbientNativeSmoke cityPedestrians cityResidentMotion cityTraffic saigonTraffic benchSeats
```
