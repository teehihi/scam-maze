# Chapter 1: coffee at Chợ Lớn

The fictional coffee vendor is on the east sidewalk at the Chợ Lớn bus stop.
After getting off Bus 06, follow that sidewalk toward the market crossing; the cart
is just past the shelter. The market and Cô Ba are on the other side of the road.
This is an optional encounter in the real Chapter 1 street (New Game/Continue),
not a menu route, a quiz card, or a change to the bus or main story.

1. The vendor calls to Alex as he passes on the sidewalk and can invite him again
   after a cooldown while there is no active order. Turn toward the
   counter and press **E** to choose iced milk coffee, iced black coffee, or bạc xỉu.
   All three cost 15,000₫; choose with the arrow keys and Enter, 1–3, or a click.
   The vendor walks around the end of the cart, hands Alex the selected cup,
   and Alex takes it in his left hand and lowers it before payment is available.
   Open the carried phone with **P**, choose **Bank**, then **Scan QR** at the cart.
   The camera frame uses the actual street view. Walk with **WASD**, and drag or
   use the arrows to aim. Hold the printed plaque near the center to scan;
   **Esc** closes only the camera; **P** stows the whole phone. There is no permission prompt or real camera.
2. Read the recipient information before deciding. The app does not announce
   that the recipient and sign disagree.
3. To ask before transferring, stow the phone with **P**, face the vendor
   at the counter, and press **E**. She walks around the cart to check her
   placard before replying. Paying in cash costs 15,000 ₫ from Alex's wallet.
4. Or confirm in the simulated banking app, use **Auto fill** (or **Space** or **Enter**) for the in-game OTP,
   then press Verify to commit the simulated debit.
   Put the phone away and try to leave. The vendor calls Alex back: movement and camera are held locally, not
   teleported. Alex raises the successful transfer screen on his phone. The
   vendor reads it, turns back to inspect the cart’s placard, and only then replies.
   Settle the purchase in cash to continue. This branch costs two
   separate 15,000 ₫ in-game payments. The wrong transfer is never refunded
   automatically.

The ledger is saved immediately and replayed on Continue, including the
transfer needed to show the receipt if the cash settlement is still pending. Repeated button clicks
do not debit again, and the episode closes after cash settlement. The initial
choice leaves sufficient funds for Bus 06. The in-game scanner requests no camera permission, and the Bank app does
not initiate an external transaction. Do not scan or pay with a real banking app.

## Assets and local art preview

- The owner-supplied Phin Nhỏ fascia artwork streams separately as a transparent WebP.
  It does not gate the encounter or replace any existing image.
- Main runtime cart: `apps/game/public/assets/saigon/encounters/coffee-cart-c2g.glb`,
  the project owner's supplied Coffee Food Cart by AssetFactory, optimized for runtime.
  The project owner confirmed permission for public distribution of this runtime asset.
  The original SCAMMAZE model `coffee-cart.glb` remains a fallback if the main file
  fails to load. Both are scaled to about 2.2 m tall at x=3.75, z=-135.25,
  on the unmodified sidewalk. Assets start loading within 64 metres outdoors.
- The in-game scanner uses the camera’s position and aim to trigger a scripted
  result. It does not decode the PNG, open any bank app, or transfer real money.
  The existing `coffee-cart-qr.png` asset and runtime reference are unchanged.
- The localhost-only override at `apps/game/.private-assets/coffee-cart.local.glb`
  with `?cartAsset=local` remains available when testing a different model.
  The normal build does not require this file or URL parameter.
- The vendor is the character extracted from Franky Monyatsi’s CC BY 4.0
  source; the game supplies a lightweight rig for walking, handoff and inspection. See [credits](../../apps/game/public/assets/saigon/encounters/COFFEE_CART_CREDITS.md).
- The three owner-supplied cup GLBs are derived from `lycf2.glb`, `lycfstb.glb`,
  and `lycfstb2.glb` with Meshopt, WebP maps up to 256 px and mesh simplification.
  They stream only in the cart area; missing cups have a low-poly fallback.
  The first-person hand reuses the game's arms model. Alex is text-only.
  All eight vendor cues have the owner’s separate Vietnamese and English recordings.
  The mono MP3 derivatives under `public/audio/chapter1/phin-nho` are fetched
  only as needed; they share the regular street voice channel and sound settings.
