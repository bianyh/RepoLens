importScripts("vendor/parsers.js", "bindings.js", "sources.js", "graph.js");
self.onmessage = (e) => {
  try {
    const graph = Graph.analyze(e.data, (index) => postMessage({ index }));
    postMessage({ graph });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
