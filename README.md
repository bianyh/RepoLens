# RepoLens

Explore real JavaScript and TypeScript imports in a dependency map.

![RepoLens screenshot with example data](preview.png)

## Run locally

Download the [ZIP](https://github.com/bianyh/RepoLens/archive/refs/heads/main.zip) and open `index.html` in a modern desktop browser. For a stable local origin and access to browser features that require localhost, run the following from the project folder.

```sh
python3 -m http.server 8084 --bind 127.0.0.1
```

Open http://127.0.0.1:8084. No build, account or package installation required.

## Explore a project

Choose a local JavaScript or TypeScript folder in a browser with directory selection support. The browser may call this an upload. No files leave this page. Select a node or search a path to refocus. Green indicates a dependency and purple a caller. Mutual connections appear in both sidebar lists. Up to 16 neighbors appear on the map.

The scanner matches relative static imports, re-exports, literal dynamic imports and require calls using a regular expression. Comments or strings can produce false positives. Package aliases, computed paths and bundler rules are outside its scope. It skips common build and dependency folders. Limit the selection to 3,000 matching files and 30 MB. No code is executed.

## Development

Edit the plain HTML, CSS and JavaScript directly. Reload the page to test. The preview uses fictional demo data. Contributions with a reproducible example are welcome. Please remove personal information from examples and screenshots.

## License

[MIT](LICENSE)
