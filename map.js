// Canvas renderer. Layout is calculated once per visible subgraph. A perspective
// camera rotates real (x, y, z) coordinates without changing the graph itself.
const DependencyMap = (() => {
  const palette = [
    "#a6b9ff",
    "#73e5c4",
    "#fcbd7d",
    "#c89bff",
    "#7fddff",
    "#f4a1c7",
    "#e0e477",
    "#81a9ec",
  ];
  const random = (n) => Math.abs(Math.sin(n * 133.31 + 0.37) * 3749) % 1;
  function layout(graph, list, focus) {
    const groups = [...new Set(list.map((i) => graph.nodes[i].group))];
    const count = new Map(),
      cols = groups.length <= 1 ? 1 : Math.min(groups.length, 9);
    const map = new Map(),
      edges = [];
    for (const [i, id] of list.entries()) {
      const node = graph.nodes[id],
        group = groups.indexOf(node.group) % cols,
        k = count.get(group) || 0;
      count.set(group, k + 1);
      const a = (2 * Math.PI * group) / cols - 0.72;
      const gx = cols === 1 ? 0 : Math.cos(a) * 250,
        gy = cols === 1 ? 0 : Math.sin(a) * 161;
      const r = 38 * Math.sqrt(k),
        x = gx + r * Math.cos(k * 2.4),
        y = gy + r * Math.sin(k * 2.4);
      const size =
        5.5 + Math.min(9, Math.sqrt(node.in.length + node.out.length) * 2);
      map.set(id, {
        id,
        x: focus === id ? 0 : x,
        y: focus === id ? 0 : y,
        z: focus === id ? 0 : (random(id + 17) - 0.5) * 355,
        gx,
        gy,
        size,
        dx: 0,
        dy: 0,
      });
    }
    for (const id of list)
      for (const to of graph.nodes[id].out)
        if (map.has(to) && edges.length < 2000)
          edges.push([map.get(id), map.get(to)]);
    const points = [...map.values()];
    for (let iter = 0; iter < 85; iter++) {
      for (let a of points) {
        a.dx = (a.gx - a.x) * 0.025;
        a.dy = (a.gy - a.y) * 0.025;
      }
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i],
            b = points[j],
            x = a.x - b.x || 0.1,
            y = a.y - b.y || 0.1;
          const d2 = Math.max(16, x * x + y * y * 1.55);
          const f = (points.length < 40 ? 285 : 138) / d2;
          a.dx += x * f;
          b.dx -= x * f;
          a.dy += y * f;
          b.dy -= y * f;
        }
      for (const [a, b] of edges) {
        const f = 0.025,
          dx = (a.x - b.x) * f,
          dy = (a.y - b.y) * f;
        a.dx -= dx;
        b.dx += dx;
        a.dy -= dy;
        b.dy += dy;
      }
      for (const a of points)
        if (a.id !== focus) {
          a.x += Math.min(20, Math.max(-20, a.dx)) * 0.42;
          a.y += Math.min(20, Math.max(-20, a.dy)) * 0.42;
        }
    }
    const dx =
      focus >= 0
        ? 0
        : (Math.max(...points.map((p) => p.x)) +
            Math.min(...points.map((p) => p.x))) /
          2;
    const dy =
      focus >= 0
        ? 0
        : (Math.max(...points.map((p) => p.y)) +
            Math.min(...points.map((p) => p.y))) /
          2;
    for (const p of points) {
      p.x -= dx;
      p.y -= dy;
    }
    const scale =
      1 /
      Math.max(
        0.14,
        ...points.map((p) =>
          Math.max(Math.abs(p.x) / 365, Math.abs(p.y) / 208),
        ),
      );
    for (const a of points) {
      a.x *= scale;
      a.y *= scale;
    }
    return { points, edges };
  }
  function create(canvas, onPick) {
    const c = canvas.getContext("2d");
    let graph,
      data,
      selected = 0,
      hover = -1,
      picked = [],
      zoom = 1,
      theta = 0,
      tilt = 0.22,
      pan = [0, 0],
      drag = null,
      three = false,
      rotate = false,
      show = true,
      route = [],
      alpha = 0;
    let width = 0,
      height = 0,
      last = 0,
      visible = true;
    let reserved = [];
    const predicted = (id) => palette[graph.nodes[id].color % palette.length];
    function draw() {
      if (!data || !width || !height) return;
      const sx = width / 2 + pan[0],
        sy = height / 2 + pan[1],
        scale =
          Math.max(0.05, Math.min((width - 94) / 780, (height - 64) / 478)) *
          zoom;
      const gradient = c.createRadialGradient(
        width * 0.5,
        height * 0.48,
        10,
        width * 0.5,
        height * 0.48,
        width * 0.65,
      );
      gradient.addColorStop(0, "#1a2842");
      gradient.addColorStop(0.8, "#0d1526");
      gradient.addColorStop(1, "#0b1121");
      c.fillStyle = gradient;
      c.fillRect(0, 0, width, height);
      for (let i = 0; i < width; i += 24)
        for (let j = 0; j < height; j += 24) {
          c.fillStyle = "#526c9645";
          c.fillRect(i + 9, j + 12, 1.1, 1.1);
        }
      function circle(x, y, r, color) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      const focus = hover >= 0 ? hover : selected;
      const front = new Set([
        focus,
        ...graph.nodes[focus].in,
        ...graph.nodes[focus].out,
        ...route,
      ]);
      const highlightedEdges = new Set();
      for (let i = 1; i < route.length; i++) {
        highlightedEdges.add(route[i - 1] + "/" + route[i]);
        highlightedEdges.add(route[i] + "/" + route[i - 1]);
      }
      for (const p of data.points) {
        const x = p.x * Math.cos(theta) - p.z * Math.sin(theta),
          z = p.x * Math.sin(theta) + p.z * Math.cos(theta);
        const y = p.y * Math.cos(tilt) - z * Math.sin(tilt);
        const depth = three ? p.y * Math.sin(tilt) + z * Math.cos(tilt) : 0;
        const k = 1000 / (1000 - depth);
        p.u = sx + (three ? x : p.x) * scale * k;
        p.v = sy + (three ? y : p.y) * scale * k;
        p.k = k;
        p.r = Math.max(
          3,
          (p.size + (p.id === focus ? 4 : 0)) *
            k *
            Math.min(1.25, Math.max(0.54, Math.sqrt(scale))),
        );
      }
      function curve(a, b, s) {
        const x = a.u + (b.u - a.u) * s,
          y = a.v + (b.v - a.v) * s,
          bend = s * (1 - s) * 0.36;
        return [x + (a.v - b.v) * bend, y + (b.u - a.u) * bend];
      }
      for (const [a, b] of data.edges) {
        const direct = focus === a.id || focus === b.id;
        const highlighted = highlightedEdges.has(a.id + "/" + b.id);
        const loop =
          graph.nodes[a.id].cycle >= 0 &&
          graph.nodes[a.id].cycle === graph.nodes[b.id].cycle;
        const active = direct || highlighted || loop;
        const col = highlighted
          ? "#ffe4a1"
          : loop
            ? "#fa8f91"
            : a.id === focus
              ? "#7ee7cc"
              : b.id === focus
                ? "#cab2ff"
                : "#6d8bb7";
        if (a === b) {
          const radius = a.r + 6,
            x = a.u + radius * 0.9,
            y = a.v - radius * 0.9;
          c.strokeStyle = col;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(x, y, radius, 0, Math.PI * 2);
          c.stroke();
          c.fillStyle = col;
          c.beginPath();
          c.moveTo(x - 4, y - radius - 4);
          c.lineTo(x + 5, y - radius);
          c.lineTo(x - 4, y - radius + 4);
          c.fill();
          continue;
        }
        const [cx, cy] = curve(a, b, 0.5);
        c.beginPath();
        c.moveTo(a.u, a.v);
        c.quadraticCurveTo(
          2 * cx - (a.u + b.u) / 2,
          2 * cy - (a.v + b.v) / 2,
          b.u,
          b.v,
        );
        c.strokeStyle =
          col + (active ? "ab" : data.edges.length > 500 ? "23" : "75");
        c.lineWidth = active ? 1.9 : 1;
        c.stroke();
        if (active || data.edges.length < 90) {
          const d = Math.hypot(a.u - b.u, a.v - b.v);
          if (d < b.r + a.r + 9) continue;
          const t = 1 - (b.r + 5) / d;
          const [x, y] = curve(a, b, t),
            [x0, y0] = curve(a, b, t - 0.04);
          c.save();
          c.translate(x, y);
          c.rotate(Math.atan2(y - y0, x - x0));
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(-6, 3);
          c.lineTo(-6, -3);
          c.closePath();
          c.fillStyle = col;
          c.fill();
          c.restore();
          if (active && !reduceMotion) {
            const [u, v] = curve(a, b, (alpha + random(a.id)) % 1);
            circle(u, v, 2.5, col);
          }
        }
      }
      picked = [...data.points].sort((a, b) => a.k - b.k);
      for (const p of picked) {
        const { u, v, r, id } = p,
          col = predicted(id),
          hot = id === focus,
          lit = hot || id === selected || route.includes(id);
        if (lit || picked.length < 45) {
          const glow = c.createRadialGradient(u, v, 0, u, v, r * 4);
          glow.addColorStop(0, col + "60");
          glow.addColorStop(1, col + "00");
          circle(u, v, r * 4, glow);
        }
        circle(u, v, r + 2, "#0b1424");
        circle(u, v, r, col);
        circle(u, v, r * 0.62, hot ? "#f8fafb" : col);
        circle(u - r * 0.23, v - r * 0.25, r * 0.3, "#ffffff8c");
        if (lit || graph.nodes[id].cycle >= 0) {
          c.strokeStyle = lit ? "#fbfaff" : "#ff9a99";
          c.lineWidth = 1.6;
          c.beginPath();
          c.arc(u, v, r + 5, 0, Math.PI * 2);
          c.stroke();
        }
      }
      const occupied = [...reserved];
      for (const p of picked) p.label = null;
      const ranked = picked.slice().sort((a, b) => score(b) - score(a));
      function score(p) {
        return (
          (p.id === focus
            ? 200
            : p.id === selected
              ? 150
              : front.has(p.id)
                ? 90
                : 0) + p.r
        );
      }
      for (const p of ranked) {
        if (!show && p.id !== focus) continue;
        const active = p.id === focus;
        const node = graph.nodes[p.id];
        let name = node.path.split("/").at(-1);
        if (name.length > 24) name = name.slice(0, 12) + "…" + name.slice(-8);
        if (p.u < 0 || p.v < 0 || p.u > width || p.v > height) continue;
        c.font =
          (active ? "700 " : "500 ") +
          (width < 500 ? 10 : 12) +
          "px Mono, monospace";
        c.textAlign = "center";
        const w = c.measureText(name).width + 14,
          h = active ? 26 : 22,
          mid = Math.max(4, Math.min(width - w - 4, p.u - w / 2)),
          options = [
            [mid, p.v + p.r + 8],
            [mid, p.v - p.r - h - 8],
            [p.u + p.r + 9, p.v - h / 2],
            [p.u - p.r - w - 9, p.v - h / 2],
          ];
        const place = options.find(([x, y]) => {
          if (x < 3 || y < 3 || x + w > width - 3 || y + h > height - 3)
            return false;
          if (
            occupied.some(
              (q) =>
                x < q.x + q.w + 3 &&
                q.x < x + w + 3 &&
                y < q.y + q.h + 3 &&
                q.y < y + h + 3,
            )
          )
            return false;
          return !picked.some(
            (q) =>
              q !== p &&
              q.u >= x - q.r - 3 &&
              q.u < x + w + q.r + 3 &&
              q.v > y - q.r - 3 &&
              q.v < y + h + q.r + 3,
          );
        });
        if (!place) continue;
        const [x, y] = place;
        occupied.push({ x, y, w, h });
        c.fillStyle = active ? predicted(p.id) : "#0b1324ed";
        c.beginPath();
        c.roundRect(x, y, w, h, 6);
        c.fill();
        c.fillStyle = active ? "#0c101a" : "#e3e8fc";
        c.fillText(name, x + w / 2, y + h / 2 + 4);
        p.label = { x, y, w, h };
      }
    }
    const controls = [
      ...canvas.parentElement.querySelectorAll(".zoom,.hint,.switches"),
    ];
    function reserveControls() {
      const rect = canvas.getBoundingClientRect();
      reserved = controls.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.left - rect.left,
          y: r.top - rect.top,
          w: r.width,
          h: r.height,
        };
      });
    }
    function resize() {
      const dpr = Math.min(2, devicePixelRatio || 1);
      reserveControls();
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }
    function hit(e) {
      const rect = canvas.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      return (
        picked.findLast(
          (p) =>
            Math.hypot(x - p.u, y - p.v) < p.r + 6 ||
            (p.label &&
              x >= p.label.x &&
              x < p.label.x + p.label.w &&
              y >= p.label.y &&
              y < p.label.y + p.label.h),
        )?.id ?? -1
      );
    }
    function magnify(factor) {
      zoom = Math.min(5, Math.max(0.38, zoom * factor));
      draw();
    }
    canvas.onpointerdown = (e) => {
      drag = { x: e.clientX, y: e.clientY, distance: 0 };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (drag) {
        const x = e.clientX - drag.x,
          y = e.clientY - drag.y;
        drag.distance += Math.abs(x) + Math.abs(y);
        drag.x = e.clientX;
        drag.y = e.clientY;
        if (three && !e.shiftKey) {
          theta += x * 0.008;
          tilt = Math.min(1.3, Math.max(-1.3, tilt + y * 0.008));
        } else {
          pan[0] += x;
          pan[1] += y;
        }
        draw();
      } else {
        const id = hit(e);
        if (id !== hover) {
          hover = id;
          canvas.style.cursor = id >= 0 ? "pointer" : "grab";
          canvas.title = graph.nodes[id]?.path || "";
          draw();
        }
      }
    };
    canvas.onpointerup = (e) => {
      const id = hit(e);
      if (drag && drag.distance < 6 && id >= 0) onPick(id);
      drag = null;
    };
    canvas.onpointercancel = () => {
      drag = null;
    };
    canvas.onpointerleave = () => {
      hover = -1;
      draw();
    };
    canvas.onwheel = (e) => {
      if (!e.ctrlKey) {
        e.preventDefault();
        magnify(Math.exp(-e.deltaY * 0.001));
      }
    };
    new ResizeObserver(resize).observe(canvas);
    const bounds = new ResizeObserver(() => {
      reserveControls();
      draw();
    });
    for (const element of controls) bounds.observe(element);
    new IntersectionObserver(
      (entries) => (visible = entries[0].isIntersecting),
    ).observe(canvas);
    function animate(now) {
      if (
        visible &&
        !document.hidden &&
        now - last > 52 &&
        (!reduceMotion || rotate)
      ) {
        last = now;
        alpha = now / 2150;
        if (three && rotate && !drag && hover === -1) theta += 0.009;
        draw();
      }
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
    function home() {
      zoom = 1;
      pan = [0, 0];
      theta = 0;
      tilt = 0.22;
      draw();
    }
    return {
      update(g, ids, id, center, trail = []) {
        graph = g;
        selected = id;
        hover = -1;
        route = trail;
        data = layout(graph, ids, center ? id : -1);
        home();
      },
      pick(id) {
        selected = id;
        hover = -1;
        draw();
      },
      labels(value) {
        show = value;
        draw();
      },
      depth(value) {
        three = value;
        home();
      },
      spin(value) {
        rotate = value;
      },
      home,
      magnify,
      draw: resize,
    };
  }
  return { layout, create, palette };
})();
