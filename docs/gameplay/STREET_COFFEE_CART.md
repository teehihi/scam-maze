# Chapter 1: coffee at Chợ Lớn

The fictional coffee vendor is on the east sidewalk at the Chợ Lớn bus stop.
After getting off Bus 06, follow that sidewalk toward the market crossing; the cart
is just past the shelter. The market and Cô Ba are on the other side of the road.
This is an optional encounter in the real Chapter 1 street (New Game/Continue),
not a menu route, a quiz card, or a change to the bus or main story.

1. The vendor calls to Alex once as he passes on the sidewalk. Turn toward the
   counter and press **E** to order iced condensed-milk coffee.
   Open the carried phone with **P**, choose **Bank QR**, then **Scan QR**.
   The camera frame uses the actual street view. Walk with **WASD**, and drag or
   use the arrows to aim. Hold the printed plaque near the center to scan;
   **Esc** closes only the camera; **P** stows the whole phone. There is no permission prompt or real camera.
2. Read the recipient information before deciding. The app does not announce
   that the recipient and sign disagree.
3. Put the phone away and press **E** to ask the vendor before transferring.
   Paying the vendor in cash costs 15,000 ₫ from Alex's in-game wallet.
4. Or confirm in the simulated banking app, use **Space** or **Enter** to fill
   the local demo OTP, and deliberately press Verify to commit the in-game debit.
   Put the phone away and try to leave. The vendor calls Alex back: movement and camera are held locally, not
   teleported. When Alex shows the recipient, the vendor turns toward the
   held phone, and the saved in-game receipt is presented in the dialogue.
   Settle the purchase in cash to continue. This branch costs two
   separate 15,000 ₫ in-game payments. The wrong transfer is never refunded
   automatically.

The ledger is saved immediately and replayed on Continue, including the
transfer needed to show the receipt if the cash settlement is still pending. Repeated button clicks
do not debit again, and the episode closes after cash settlement. The initial
choice leaves sufficient funds for Bus 06. No network transaction, camera
permission, third-party URL or real account is involved. An external QR scanner
gets simulation warning text only. The original payment QR is not shipped, and
any actual contribution feature is separate.

## Assets and local art preview

- Original runtime cart: `apps/game/public/assets/saigon/encounters/coffee-cart.glb`,
  251,008 bytes, 6,005 triangles, prepared from the Blender source script
  `apps/game/scripts/assets/generate-original-coffee-cart.py`. The cart stands
  at native world x=3.75, z=-135.25, on a small red-tinted patch of the same
  square tile used by the surrounding sidewalk. Both cart variants scale
  uniformly to 73% (about 2.2 m tall) in the scene. The loading gate starts asset fetching within
  64 metres of the encounter after the player steps outdoors.
- The visible placard and in-game scan results are scripted demo labels; the PNG’s encoded payload is
  `SCAMMAZE DEMO - KHONG CHUYEN TIEN` (not a URI or a banking payload).
  To check the rendered sign with an external scanner, stand about a metre
  in front of the cart and face the sign straight on. Use a reader that
  displays plain-text QR results; this code does not open a payment app.
- A private development override can use the owner's supplied Coffee Food Cart
  by AssetFactory (Sketchfab Standard, asset ID
  `3aaa668d22eb4014b1321dc23b96975b`). Place a copy of the prepared GLB at
  `apps/game/.private-assets/coffee-cart.local.glb`; run `pnpm dev:game` and
  open the localhost game with `?cartAsset=local`. This local-only serving path
  is not included in production builds. Without it, the original runtime cart
  is used automatically.
- The vendor is the character extracted from Franky Monyatsi’s CC BY 4.0
  source; it is a static pose pending a rig. See [credits](../../apps/game/public/assets/saigon/encounters/COFFEE_CART_CREDITS.md).
- No drink inventory/handheld cup or audio recordings are added in this slice.
  Drink props and voice are follow-ups once supplied. English and Vietnamese
  captions use the authored encounter directly.
