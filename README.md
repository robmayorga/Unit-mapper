# Unit Mapper

Unit Mapper is a personal map of your process unit. Each module has decks, and each deck is a square view from above. You put pumps, exchangers, vessels, valves, and safety gear on the map so you can learn where they sit before you walk out there.

The maps stay on your iPhone. Open the site once, add it to your home screen, and use that icon from then on.

## Add it to your iPhone home screen

Use Safari. The home-screen icon is created from Safari's Share menu.

1. Open the Unit Mapper link in Safari.
2. Tap the Share button (the square with the arrow).
3. Tap **Add to Home Screen**.
4. Tap **Add**.

The icon lands next to your other apps. Open Unit Mapper from that icon. It fills the screen and still opens when you are out of signal, after the first visit has loaded.

Add the icon first, then enter your tags in the home-screen app. The home-screen app keeps its own saved maps.

Your iPhone can clear website data when storage gets tight. A backup in iCloud Drive is the copy that survives a new phone or a full reset. Take one when you have entered a module you would hate to type again.

## Find equipment

The button at the top right is the module. Tap it to switch modules, add a module, rename one, or delete one.

A new module starts with Grade, Deck 1, Deck 2, Deck 3, and Roof. In that same module screen you can add a deck, rename it, move it up or down, or remove it.

The words on the four sides of the map (Pipe rack side, Stairs, Road side, Unit boundary) belong to the whole module. Tap a side name to change it. North stays at the top.

Tap **+ Add equipment**, then tap the spot on the map. Type the tag, such as P-301A, pick a type, and add a short description. Tap **+ Add equipment** again if you change your mind before tapping the map.

Tap an icon to open its card. **Edit** changes the tag, type, description, or note. **Delete** asks you to confirm. Press and hold an icon, then drag, to move it. The spot is remembered as a fraction of the map, so it stays in the same place on a different screen size.

Pinch with two fingers to zoom in, up to about six times, and slide those fingers to move around a crowded deck. **Fit** puts the whole deck back on the screen. A deck with many tags draws smaller icons and hides the names until you zoom in. The selected tag keeps its name. Taps, placing, and dragging still land on the same spot you see under your finger.

In the module screen, each deck can be **Square**, **Wide**, or **Tall**. Wide is twice as wide as it is tall. Tall is twice as tall as it is wide. Equipment stays at the same fraction of the deck, so nothing jumps to a new place.

Select a tag to change its footprint. Drag a corner or an edge to stretch it, or open **Edit** and type the width and height as a percent of the deck. **Rotate 90°** swaps the two sides. A vessel can use a round footprint. The size is part of the tag, so a tower that spans several decks has the same footprint on each of them. A very small footprint shows the icon.

## When the app updates

Open the home-screen icon while you are online. Unit Mapper looks for a new version as it opens. If the screen still looks like the old one, close the app from the app switcher (swipe it away) and open the icon again. The next open uses the new version. Your tags, photos, and decks stay on the phone.

## Towers, columns, and stacks

Some equipment passes through more than one deck. In the add or edit form, turn on **Spans decks** and pick the first and last deck, such as Grade through Deck 3.

That tag is one item with one spot on the map. The same spot is used on every deck in the range. On the deck where you added it, the icon is solid. On the other decks it is drawn with a dashed outline and a short badge such as G–D3.

Move it or edit the note on any of those decks, and the change shows on all of them. Search shows the range, such as C-101 · Module 3 · Grade–Deck 3.

If you add a deck between the first and last deck, the column shows on that new deck too. Removing a deck in the middle leaves the column on the decks that remain.

## Photos

Open an item and tap the photo box. **Take photo** uses the camera. **Choose from library** uses pictures already on the phone. You can attach more than one. Each picture is shrunk so the long side is about 1280 pixels and saved on this phone with the item.

## Search

Tap the magnifying glass. Type a tag, a type (pump, valve, ladder), or words from the description. Tap a result to see a small map of its deck, then **Open full map** to land on that deck with the item selected. A column's result includes the deck range.

## Backups

1. Tap the module button.
2. Tap **Back up this phone**.
3. When the backup is ready, tap **Save or share**.
4. On iPhone the share sheet opens. Tap **Save to Files**, choose **iCloud Drive**, then Save.

The file is one JSON document. It includes every module, deck, tag, note, photo, and deck span.

To load a backup:

1. Tap the module button.
2. Tap **Restore a backup**.
3. Choose the file in Files.
4. Choose what to do:
   - **Merge** keeps every item already on this phone and also brings in items from the file. When both copies have the same item, the later edit is the one you see. Photos from both copies are kept.
   - **Replace** loads the file as the maps on this phone. Use this on a new phone. Take a backup first if you still want what is on the phone now.

Deleting a module removes its decks, tags, and photos from the phone. Deleting a column removes it from every deck it spans.

## For the person who publishes the site

This is a static site. Asset paths are relative, so a GitHub Pages project address such as `https://<user>.github.io/<repo>/` works without baking the repository name into the build.

The workflow in `.github/workflows/pages.yml` builds the site and deploys it to GitHub Pages. In the GitHub repository, open Settings → Pages and set the source to **GitHub Actions**. The published site is https://robmayorga.github.io/Unit-mapper/.

```bash
npm install
npm run dev
```

```bash
npm run build
npm test
```

`npm test` runs the app in a phone-sized browser (390×844), including add, move, edit, delete, deck spans, zoom, resizing a footprint, search, photos, offline reload, and export then import. Old backups that have no size still load.
