"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type p5Types from "p5";

interface Node {
  word: string;
  pos: p5Types.Vector;
  vel: p5Types.Vector;
  baseAngle: number;
  radius: number;
}

type RegisterWordHandler = (handler: (term: string) => void) => void;

type SketchFactory = (registerWordHandler: RegisterWordHandler) => (p: p5Types) => void;

const createSketch: SketchFactory = (registerWordHandler) => (p) => {
  const nodes: Node[] = [];
  let center: p5Types.Vector;
  let overlay = true;

  const fromAngle = (angle: number, magnitude: number) =>
    p.createVector(Math.cos(angle), Math.sin(angle)).mult(magnitude);

  const addNode = (word: string, baseRadiusFactor = 0.28, jitter = 60) => {
    const baseAngle = p.random(p.TWO_PI);
    const radius =
      Math.min(p.width, p.height) * baseRadiusFactor + p.random(-jitter, jitter);
    const offset = fromAngle(baseAngle, radius);
    const position = p.createVector(center.x + offset.x, center.y + offset.y);

    nodes.push({
      word,
      pos: position,
      vel: p.createVector(0, 0),
      baseAngle,
      radius,
    });
  };

  const fetchRelated = async (term: string) => {
    if (!term.trim()) return;
    addNode(term, 0.26, 40);

    try {
      const response = await fetch(
        `https://api.datamuse.com/words?ml=${encodeURIComponent(term)}&max=12`
      );
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }

      const related: { word: string }[] = await response.json();
      related.forEach((entry) => {
        addNode(entry.word);
      });
    } catch (error) {
      console.error("Failed to fetch related words", error);
    }
  };

  const updatePhysics = () => {
    const pullRadius = 120;
    const rotationSpeed = 0.002;

    nodes.forEach((node) => {
      const relative = p.createVector(node.pos.x - center.x, node.pos.y - center.y);
      relative.rotate(rotationSpeed);
      node.pos = p.createVector(center.x + relative.x, center.y + relative.y);
    });

    nodes.forEach((node) => {
      const toMouse = p.createVector(p.mouseX - node.pos.x, p.mouseY - node.pos.y);
      const distMouse = toMouse.mag();

      if (distMouse < pullRadius && distMouse > 0) {
        const pullStrength = p.map(distMouse, pullRadius, 0, 0, 0.7);
        node.vel.add(toMouse.setMag(pullStrength));
      }

      const desired = fromAngle(node.baseAngle, node.radius);
      const target = p.createVector(center.x + desired.x, center.y + desired.y);
      const spring = p
        .createVector(target.x - node.pos.x, target.y - node.pos.y)
        .mult(0.015);
      node.vel.add(spring);

      node.vel.mult(0.96);
      node.pos.add(node.vel);
    });
  };

  const drawLinks = () => {
    const linkCount = 3;
    p.stroke(200, 200, 200, 40);
    p.strokeWeight(1);

    nodes.forEach((origin, index) => {
      const distances = nodes
        .map((node, nodeIndex) => ({
          node,
          index: nodeIndex,
          distance: p.dist(origin.pos.x, origin.pos.y, node.pos.x, node.pos.y),
        }))
        .filter(({ index: nodeIndex }) => nodeIndex !== index)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, linkCount);

      distances.forEach(({ node }) => {
        p.line(origin.pos.x, origin.pos.y, node.pos.x, node.pos.y);
      });
    });
  };

  const drawNodes = () => {
    nodes.forEach((node) => {
      p.noStroke();
      p.fill(235);
      p.circle(node.pos.x, node.pos.y, 4);
      p.fill(210);
      p.text(node.word, node.pos.x + 8, node.pos.y - 8);
    });
  };

  p.setup = () => {
    p.createCanvas(p.windowWidth, p.windowHeight);
    center = p.createVector(p.width / 2, p.height / 2);
    p.textFont("ui-sans-serif, system-ui");
    p.textSize(14);
    p.noStroke();
    registerWordHandler(fetchRelated);
    addNode("connection", 0.26, 40);
  };

  p.windowResized = () => {
    p.resizeCanvas(p.windowWidth, p.windowHeight);
    center.set(p.width / 2, p.height / 2);
  };

  p.draw = () => {
    p.background(11);
    updatePhysics();
    drawLinks();
    drawNodes();

    if (overlay) {
      p.noStroke();
      p.fill(230);
      p.textAlign(p.LEFT, p.BOTTOM);
      p.text(
        "quiet pull · stretch → return → turn\ntype a word above, press add\ndrag your mouse to feel the field",
        16,
        p.height - 16
      );
      p.textAlign(p.LEFT, p.BASELINE);
    }
  };

  p.keyPressed = () => {
    if (p.key === " ") {
      overlay = !overlay;
    }

    if (p.key === "S") {
      p.saveCanvas("gravity-of-connections", "png");
    }
  };
};

export default function Home() {
  const canvasParentRef = useRef<HTMLDivElement>(null);
  const addWordRef = useRef<(term: string) => void>();
  const [term, setTerm] = useState("");
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let p5Instance: p5Types | undefined;
    let isMounted = true;

    import("p5")
      .then((p5) => {
        if (!isMounted || !canvasParentRef.current) return;

        const sketch = createSketch((handler) => {
          addWordRef.current = handler;
          setIsReady(true);
        });

        p5Instance = new p5.default(sketch, canvasParentRef.current);
      })
      .catch((error) => {
        console.error("Failed to load p5", error);
      });

    return () => {
      isMounted = false;
      addWordRef.current = undefined;
      p5Instance?.remove();
    };
  }, []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!term.trim()) return;
    addWordRef.current?.(term.trim());
    setTerm("");
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0b0b0b] text-zinc-100">
      <div ref={canvasParentRef} className="absolute inset-0" />

      <div className="pointer-events-none relative z-10 flex min-h-screen flex-col">
        <form
          onSubmit={handleSubmit}
          className="pointer-events-auto fixed left-4 top-4 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-4 py-2 text-sm backdrop-blur"
        >
          <label className="sr-only" htmlFor="word">
            Add a word
          </label>
          <input
            id="word"
            type="text"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="type a word… e.g. gravity / memory / 牵引"
            className="w-60 rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-400 focus:border-white/40"
          />
          <button
            type="submit"
            className="rounded-xl border border-white/10 bg-white/10 px-3 py-2 font-medium text-zinc-100 transition hover:border-white/30 hover:bg-white/20"
            disabled={!isReady}
          >
            add
          </button>
          <span className="hidden items-center gap-2 text-xs text-zinc-300 sm:flex">
            Keys: <kbd className="rounded border border-white/20 px-1">SPACE</kbd>
            <span className="text-[10px] uppercase text-zinc-500">overlay</span>
            <kbd className="rounded border border-white/20 px-1">S</kbd>
            <span className="text-[10px] uppercase text-zinc-500">save</span>
          </span>
        </form>
      </div>
    </main>
  );
}
