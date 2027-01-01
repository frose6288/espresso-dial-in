# Espresso Dial In

A phone app that walks you through dialing in espresso on the Breville Barista Pro (BES878), one step at a time.

**Open it:** https://frose6288.github.io/espresso-dial-in/

On Android, open the link in Chrome, tap the three-dot menu, then **Add to Home screen** and **Install**. After that it works with no signal. Your beans and shots stay on your phone.

## The method

1. Start at grind 15 with 18 g of beans, and stop at 36 g of coffee.
2. Adjust the grind until that takes 30 to 35 seconds.
3. Taste it, then change one thing at a time:

| It tastes | Change |
|---|---|
| Sour | More yield |
| Bitter | Less yield |
| Watery | Finer grind |
| Muddy | Coarser grind |

4. If yield and grind don't fix it, change the water temperature.

This comes from the [Breville manual](https://assets.breville.com/BES878/BES878_USCM_IB_K22_FA_LR.pdf) and the video [How to Dial In Breville Barista Pro](https://www.youtube.com/watch?v=D-bV4j-Z-sU). Neither says how far to move each time. Those amounts are this app's own choice and are marked `OUR CHOICE` in `js/logic.js`.

## For whoever edits the code

Plain HTML, CSS and JavaScript, with nothing to install or build.

- `js/logic.js` holds the advice, `js/store.js` the saved data, `js/screens.js` the wording, and `js/app.js` the taps and timer.
- `npm start` serves it at http://localhost:8080, and `npm test` checks the advice.
- Run `npm run stamp` after changing any app file. Without it, phones keep showing the old version.
