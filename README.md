# Orbita · Solar System explorer

**[Open the live demo ↗](https://tretaynmu-art.github.io/orbita/)** · [Portfolio](https://tretaynmu-art.github.io/)

[![Explore Earth in Orbita](https://tretaynmu-art.github.io/orbita.gif)](https://tretaynmu-art.github.io/orbita/)


<p align="center"><img width="23%" alt="Earth" src="earth-poster.jpg"> <img width="23%" alt="Mars" src="mars-poster.jpg"> <img width="23%" alt="Jupiter" src="jupiter-poster.jpg"> <img width="23%" alt="Neptune" src="neptune-poster.jpg"> </p>

Pick a date, compare planets and build a guided flight across the Solar System. The Russian-language interface runs in a browser. Planet portraits above come from the app.

**Try it locally** · Web build

1. Download this repository with **Code → Download ZIP** and unpack it.
2. Extract all four numbered ZIP files into the same directory. Each contains a different part of the site.
3. From that directory run `python -m http.server 8080 --bind 127.0.0.1 --directory dist` and open [localhost](http://127.0.0.1:8080).

### How it works

- [Ephemeris](ephemeris.js) reads local NASA/JPL Horizons samples at UTC midnight. The camera view uses illustrative scales.
- [Tour engine](tour-engine.js) keeps track of flight, arrival and pause states. Start with an Earth → Mars → Jupiter tour.
- [Body data](data.js) holds physical parameters for the Sun, eight planets and the Moon.

The files above are readable copies. The runnable modules live under `dist` after extraction. Run `node tests/science.mjs` and `node tests/tour-engine21.mjs` with Node.js 24 to check the catalog and tour logic.

See [asset credits](SOURCES-assets.md) and the bundled source notes for data, imagery and third-party licenses.
