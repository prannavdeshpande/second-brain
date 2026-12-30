import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  FileText,
  Folder as FolderIcon,
  Hash,
  Info,
  List,
  Maximize2,
  Network,
  Plus,
  Search,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useWorkspace } from "@/components/layout/AppLayout";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi } from "@/lib/api";
import { getContentKindInfo } from "@/lib/format";
import type { ContentItem, Folder } from "@/types/api";
import { cn } from "@/lib/utils";

type NodeKind = "content" | "folder" | "tag";

interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  color: string;
  radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  depth: number;
  degree: number;
  content?: ContentItem;
  folder?: Folder;
}

interface GraphEdge {
  source: string;
  target: string;
  kind: "folder" | "tag";
}

function buildTruthfulGraph(
  items: ContentItem[],
  folders: Folder[],
  showFolders: boolean,
  showTags: boolean,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodesMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const seeded = (i: number, total: number, ring: number) => {
    const angle = (i / Math.max(total, 1)) * Math.PI * 2;
    return {
      x: Math.cos(angle) * ring + (Math.sin(i * 17.3) * 18),
      y: Math.sin(angle) * ring + (Math.cos(i * 11.7) * 18),
    };
  };

  if (showFolders) {
    folders.forEach((folder, idx) => {
      const pos = seeded(idx, folders.length, 140);
      nodesMap.set(`folder:${folder._id}`, {
        id: `folder:${folder._id}`,
        kind: "folder",
        label: folder.name,
        color: "#7ADB87",
        radius: 17,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        depth: 0.9,
        degree: 0,
        folder,
      });
    });
  }

  const tagCounts = new Map<string, number>();
  if (showTags) {
    items.forEach((item) => {
      item.tags.forEach((t) => {
        const key = t.toLowerCase();
        tagCounts.set(key, (tagCounts.get(key) || 0) + 1);
      });
    });
    const tagEntries = Array.from(tagCounts.entries());
    tagEntries.forEach(([tag, count], idx) => {
      const pos = seeded(idx, tagEntries.length, 260);
      nodesMap.set(`tag:${tag}`, {
        id: `tag:${tag}`,
        kind: "tag",
        label: `#${tag}`,
        color: "#ADC7FF",
        radius: Math.min(18, 9 + count * 1.4),
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        depth: 0.65,
        degree: 0,
      });
    });
  }

  items.forEach((item, idx) => {
    const kind = getContentKindInfo(item.contentType, item.fileType);
    const pos = seeded(idx, items.length, 195 + (idx % 3) * 32);
    const nodeId = `content:${item._id}`;
    nodesMap.set(nodeId, {
      id: nodeId,
      kind: "content",
      label: item.title,
      color: kind.dotColor,
      radius: 11,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      depth: 1.0,
      degree: 0,
      content: item,
    });

    if (showFolders && item.folder && nodesMap.has(`folder:${item.folder}`)) {
      edges.push({ source: nodeId, target: `folder:${item.folder}`, kind: "folder" });
    }
    if (showTags) {
      item.tags.forEach((t) => {
        const target = `tag:${t.toLowerCase()}`;
        if (nodesMap.has(target)) {
          edges.push({ source: nodeId, target, kind: "tag" });
        }
      });
    }
  });

  edges.forEach((edge) => {
    const s = nodesMap.get(edge.source);
    const t = nodesMap.get(edge.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  });

  return { nodes: Array.from(nodesMap.values()), edges };
}

const KnowledgeGraph: React.FC = () => {
  const navigate = useNavigate();
  const { folders, openAddContent } = useWorkspace();
  const actions = useContentActions();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [showFolders, setShowFolders] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const [filterText, setFilterText] = useState("");
  const [viewMode, setViewMode] = useState<"graph" | "list">(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return "list";
    }
    return "graph";
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoomDisplay, setZoomDisplay] = useState(1);

  // Camera & physics refs (kept out of React state for 60fps rendering)
  const nodesRef = useRef<GraphNode[]>([]);
  const edgesRef = useRef<GraphEdge[]>([]);
  const nodeMapRef = useRef<Map<string, GraphNode>>(new Map());
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{
    type: "pan" | "node" | null;
    nodeId?: string;
    startX: number;
    startY: number;
    moved: boolean;
  }>({ type: null, startX: 0, startY: 0, moved: false });
  const alphaRef = useRef(1);

  const contentQuery = useQuery({
    queryKey: ["content", "graph"],
    queryFn: async () => contentApi.listMine({ page: 1, limit: 100 }),
  });

  const items = useMemo(() => contentQuery.data?.data ?? [], [contentQuery.data?.data]);
  // The canvas is only on the page once there is something to show.
  const hasItems = items.length > 0;
  const totalItems = contentQuery.data?.total ?? 0;

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  // Build graph when real data or toggles change
  const graphData = useMemo(
    () => buildTruthfulGraph(items, folders, showFolders, showTags),
    [items, folders, showFolders, showTags],
  );

  useEffect(() => {
    nodesRef.current = graphData.nodes;
    edgesRef.current = graphData.edges;
    nodeMapRef.current = new Map(graphData.nodes.map((n) => [n.id, n]));
    alphaRef.current = 1;
    if (selectedNodeId && !nodeMapRef.current.has(selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [graphData, selectedNodeId]);

  const matchingIds = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      graphData.nodes
        .filter((n) => n.label.toLowerCase().includes(q))
        .map((n) => n.id),
    );
  }, [graphData.nodes, filterText]);

  const selectedNode = useMemo(
    () => graphData.nodes.find((n) => n.id === selectedNodeId) || null,
    [graphData.nodes, selectedNodeId],
  );

  const neighborNodes = useMemo(() => {
    if (!selectedNode) return [];
    const connected = new Set<string>();
    graphData.edges.forEach((e) => {
      if (e.source === selectedNode.id) connected.add(e.target);
      else if (e.target === selectedNode.id) connected.add(e.source);
    });
    return graphData.nodes.filter((n) => connected.has(n.id));
  }, [graphData, selectedNode]);

  // 60fps Canvas 2D force-directed renderer with subtle depth halos & lighting
  useEffect(() => {
    if (!hasItems || viewMode !== "graph") return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = container.clientWidth;
    let height = container.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;

    const tick = () => {
      const nodes = nodesRef.current;
      const edges = edgesRef.current;
      const nodeMap = nodeMapRef.current;
      const cam = cameraRef.current;

      // Force simulation step (cools down smoothly)
      if (alphaRef.current > 0.01 && nodes.length > 0) {
        const a = alphaRef.current;
        const repulsion = 2600;
        for (let i = 0; i < nodes.length; i++) {
          const n1 = nodes[i];
          // Gentle gravity to center
          n1.vx += -n1.x * 0.0022 * a;
          n1.vy += -n1.y * 0.0022 * a;
          for (let j = i + 1; j < nodes.length; j++) {
            const n2 = nodes[j];
            let dx = n2.x - n1.x;
            let dy = n2.y - n1.y;
            let distSq = dx * dx + dy * dy;
            if (distSq < 1) {
              dx = (Math.random() - 0.5) * 2;
              dy = (Math.random() - 0.5) * 2;
              distSq = 4;
            }
            if (distSq > 250000) continue;
            const force = (repulsion / distSq) * a;
            const dist = Math.sqrt(distSq);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            n1.vx -= fx;
            n1.vy -= fy;
            n2.vx += fx;
            n2.vy += fy;
          }
        }

        // Spring attraction along real edges
        for (const edge of edges) {
          const s = nodeMap.get(edge.source);
          const t = nodeMap.get(edge.target);
          if (!s || !t) continue;
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const targetLen = edge.kind === "folder" ? 88 : 112;
          const k = edge.kind === "folder" ? 0.035 : 0.022;
          const force = (dist - targetLen) * k * a;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          s.vx += fx;
          s.vy += fy;
          t.vx -= fx;
          t.vy -= fy;
        }

        for (const n of nodes) {
          if (dragRef.current.type === "node" && dragRef.current.nodeId === n.id) {
            n.vx = 0;
            n.vy = 0;
            continue;
          }
          n.vx *= 0.84;
          n.vy *= 0.84;
          n.x += n.vx;
          n.y += n.vy;
        }
        alphaRef.current *= 0.985;
      }

      // Render background ambient depth glow
      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains("dark");

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        20,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      if (isDark) {
        bgGrad.addColorStop(0, "rgba(26, 115, 232, 0.14)");
        bgGrad.addColorStop(0.55, "rgba(24, 28, 32, 0.96)");
        bgGrad.addColorStop(1, "rgba(16, 20, 24, 1)");
      } else {
        bgGrad.addColorStop(0, "rgba(26, 115, 232, 0.08)");
        bgGrad.addColorStop(1, "rgba(247, 249, 255, 1)");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle dot grid for spatial orientation
      const gridStep = Math.max(28, 36 * cam.zoom);
      ctx.fillStyle = isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.06)";
      const offsetX = ((width / 2 + cam.x) % gridStep + gridStep) % gridStep;
      const offsetY = ((height / 2 + cam.y) % gridStep + gridStep) % gridStep;
      for (let gx = offsetX; gx < width; gx += gridStep) {
        for (let gy = offsetY; gy < height; gy += gridStep) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }

      ctx.save();
      ctx.translate(width / 2 + cam.x, height / 2 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      const focusId = hoveredNodeId || selectedNodeId;
      const focusNeighbors = new Set<string>();
      if (focusId) {
        focusNeighbors.add(focusId);
        for (const e of edges) {
          if (e.source === focusId) focusNeighbors.add(e.target);
          else if (e.target === focusId) focusNeighbors.add(e.source);
        }
      }

      // Draw edges
      for (const edge of edges) {
        const s = nodeMap.get(edge.source);
        const t = nodeMap.get(edge.target);
        if (!s || !t) continue;
        const isEdgeFocused = focusId ? edge.source === focusId || edge.target === focusId : false;
        const isDimmed =
          (focusId && !isEdgeFocused) ||
          (matchingIds && !matchingIds.has(edge.source) && !matchingIds.has(edge.target));

        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        if (isEdgeFocused) {
          ctx.strokeStyle = edge.kind === "folder" ? "rgba(122, 219, 135, 0.85)" : "rgba(173, 199, 255, 0.85)";
          ctx.lineWidth = 1.8 / Math.sqrt(cam.zoom);
        } else {
          ctx.strokeStyle = isDark
            ? isDimmed
              ? "rgba(100, 116, 139, 0.08)"
              : "rgba(148, 163, 184, 0.24)"
            : isDimmed
              ? "rgba(100, 116, 139, 0.1)"
              : "rgba(71, 85, 105, 0.26)";
          ctx.lineWidth = 1 / Math.sqrt(cam.zoom);
        }
        ctx.stroke();
      }

      // Draw nodes with depth halo lighting
      for (const node of nodes) {
        const isSelected = node.id === selectedNodeId;
        const isHovered = node.id === hoveredNodeId;
        const isMatch = matchingIds ? matchingIds.has(node.id) : true;
        const inFocus = focusId ? focusNeighbors.has(node.id) : true;
        const alpha = !isMatch ? 0.16 : !inFocus ? 0.22 : 1;

        ctx.globalAlpha = alpha;

        // Ambient glow halo
        const haloRadius = node.radius * (isSelected || isHovered ? 2.8 : 2.1);
        const halo = ctx.createRadialGradient(node.x, node.y, node.radius * 0.2, node.x, node.y, haloRadius);
        halo.addColorStop(0, `${node.color}${isSelected || isHovered ? "66" : "33"}`);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(node.x, node.y, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        // Core node sphere
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        const sphere = ctx.createRadialGradient(
          node.x - node.radius * 0.3,
          node.y - node.radius * 0.3,
          node.radius * 0.1,
          node.x,
          node.y,
          node.radius,
        );
        sphere.addColorStop(0, "#ffffff");
        sphere.addColorStop(0.28, node.color);
        sphere.addColorStop(1, isDark ? "#0f172a" : node.color);
        ctx.fillStyle = sphere;
        ctx.fill();

        if (isSelected || isHovered) {
          ctx.lineWidth = 2 / Math.sqrt(cam.zoom);
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
        }

        // Crisp label (shown when zoomed in, hub node, hovered, selected, or matched)
        const showLabel =
          cam.zoom > 0.72 || node.kind !== "content" || isSelected || isHovered || (matchingIds && isMatch);
        if (showLabel) {
          const shortLabel = node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label;
          ctx.font = `${node.kind === "folder" ? 600 : 500} ${node.kind === "folder" ? 12 : 10.5}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillStyle = isDark ? "rgba(241, 245, 249, 0.92)" : "rgba(15, 23, 42, 0.9)";
          ctx.fillText(shortLabel, node.x, node.y + node.radius + 5);
        }

        ctx.globalAlpha = 1;
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [hasItems, viewMode, selectedNodeId, hoveredNodeId, matchingIds]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom,
      y: (clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom,
    };
  };

  const hitTestNode = (wx: number, wy: number): GraphNode | null => {
    const nodes = nodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= (n.radius + 6) * (n.radius + 6)) {
        return n;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestNode(world.x, world.y);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (hit) {
      dragRef.current = { type: "node", nodeId: hit.id, startX: e.clientX, startY: e.clientY, moved: false };
      alphaRef.current = Math.max(alphaRef.current, 0.35);
    } else {
      dragRef.current = { type: "pan", startX: e.clientX, startY: e.clientY, moved: false };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.type) {
      const world = screenToWorld(e.clientX, e.clientY);
      const hit = hitTestNode(world.x, world.y);
      setHoveredNodeId(hit?.id || null);
      return;
    }

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    drag.startX = e.clientX;
    drag.startY = e.clientY;

    if (drag.type === "pan") {
      cameraRef.current.x += dx;
      cameraRef.current.y += dy;
    } else if (drag.type === "node" && drag.nodeId) {
      const n = nodeMapRef.current.get(drag.nodeId);
      if (n) {
        n.x += dx / cameraRef.current.zoom;
        n.y += dy / cameraRef.current.zoom;
        alphaRef.current = Math.max(alphaRef.current, 0.25);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.moved) {
      const world = screenToWorld(e.clientX, e.clientY);
      const hit = hitTestNode(world.x, world.y);
      setSelectedNodeId(hit?.id || null);
    }
    dragRef.current = { type: null, startX: 0, startY: 0, moved: false };
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const next = Math.min(2.6, Math.max(0.35, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = next;
    setZoomDisplay(next);
  };

  const adjustZoom = (factor: number) => {
    const next = Math.min(2.6, Math.max(0.35, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = next;
    setZoomDisplay(next);
  };

  const resetView = () => {
    cameraRef.current = { x: 0, y: 0, zoom: 1 };
    setZoomDisplay(1);
    alphaRef.current = 0.8;
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
            <Network className="h-3 w-3" /> Interactive Knowledge Map
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Knowledge Graph</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Explore connections across your saved documents, folders, and shared tags.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border bg-secondary/50 p-0.5">
            <Button
              variant={viewMode === "graph" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => setViewMode("graph")}
            >
              <Network className="h-3.5 w-3.5" /> Graph
            </Button>
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => setViewMode("list")}
            >
              <List className="h-3.5 w-3.5" /> Index
            </Button>
          </div>
        </div>
      </div>

      {/* Truthful scope disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/8 px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          Showing <strong className="text-foreground">real structural relationships</strong> derived from your{" "}
          folders and tags ({items.length} of {totalItems} document{totalItems === 1 ? "" : "s"}). Embedding-based semantic similarity edges are not yet exposed by the backend API.
        </p>
      </div>

      {/* Controls */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Highlight node by name..."
            className="h-9 pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={showFolders ? "default" : "outline"}
            size="sm"
            className={cn(showFolders && "bg-surface-high text-secondary-accent border border-secondary-accent/40 hover:bg-surface-highest")}
            onClick={() => setShowFolders((v) => !v)}
          >
            <FolderIcon className="h-3.5 w-3.5" /> Folders
          </Button>
          <Button
            variant={showTags ? "default" : "outline"}
            size="sm"
            className={cn(showTags && "bg-surface-high text-primary border border-primary/40 hover:bg-surface-highest")}
            onClick={() => setShowTags((v) => !v)}
          >
            <Hash className="h-3.5 w-3.5" /> Tags
          </Button>
          <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
            {graphData.nodes.length} nodes · {graphData.edges.length} edges
          </Badge>
        </div>
      </div>

      {/* Graph Canvas or Accessible Index View */}
      {contentQuery.isLoading ? (
        <Skeleton className="h-[560px] w-full rounded-2xl" />
      ) : contentQuery.isError ? (
        <EmptyState
          icon={Network}
          title="Could not load knowledge graph"
          description={contentQuery.error instanceof Error ? contentQuery.error.message : "Failed to fetch items."}
          action={<Button variant="outline" onClick={() => contentQuery.refetch()}>Retry</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Network}
          title="No knowledge nodes yet"
          description="Add files, URLs, or Markdown notes with folders and tags to visualize how your knowledge connects."
          action={
            <Button variant="hero" onClick={() => openAddContent("file")}>
              <Plus className="h-4 w-4" /> Add content
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className={cn("lg:col-span-8", selectedNode ? "" : "lg:col-span-12")}>
            {viewMode === "graph" ? (
              <div
                ref={containerRef}
                className="relative h-[560px] w-full overflow-hidden rounded-2xl border border-border bg-card shadow-medium"
              >
                <canvas
                  ref={canvasRef}
                  className={cn(
                    "h-full w-full touch-none",
                    hoveredNodeId ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
                  )}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={() => {
                    setHoveredNodeId(null);
                    dragRef.current = { type: null, startX: 0, startY: 0, moved: false };
                  }}
                  onWheel={handleWheel}
                />

                {/* Legend */}
                <div className="glass-panel pointer-events-none absolute left-3 top-3 flex flex-wrap gap-3 rounded-lg px-3 py-1.5 text-[11px] text-foreground/90">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-cobalt-accent" /> Document
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-secondary-accent" /> Folder
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Tag
                  </span>
                </div>

                {/* Zoom controls */}
                <div className="glass-panel absolute bottom-3 right-3 flex items-center gap-1 rounded-lg p-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Zoom out" onClick={() => adjustZoom(0.82)}>
                    <ZoomOut className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-11 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
                    {Math.round(zoomDisplay * 100)}%
                  </span>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Zoom in" onClick={() => adjustZoom(1.22)}>
                    <ZoomIn className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Reset view" onClick={resetView}>
                    <Maximize2 className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <p className="pointer-events-none absolute bottom-3 left-3 hidden text-[11px] text-muted-foreground/80 sm:block">
                  Drag nodes to arrange · Drag canvas to pan · Scroll to zoom
                </p>
              </div>
            ) : (
              /* Accessible Fallback Index List */
              <div className="surface-card max-h-[560px] divide-y divide-border/70 overflow-y-auto">
                {graphData.nodes
                  .filter((n) => !matchingIds || matchingIds.has(n.id))
                  .map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50",
                        selectedNodeId === node.id && "bg-primary/12",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: node.color }}
                        />
                        <span className="truncate text-sm font-medium text-foreground">
                          {node.label}
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {node.kind}
                        </Badge>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {node.degree} link{node.degree === 1 ? "" : "s"}
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Node Inspector Panel */}
          {selectedNode && (
            <aside className="surface-card flex flex-col gap-4 p-5 lg:col-span-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Badge variant="outline" className="mb-2 gap-1 text-[10px] uppercase tracking-wider">
                    {selectedNode.kind === "folder" ? (
                      <FolderIcon className="h-3 w-3 text-secondary-accent" />
                    ) : selectedNode.kind === "tag" ? (
                      <Hash className="h-3 w-3 text-primary" />
                    ) : (
                      <FileText className="h-3 w-3 text-cobalt-accent" />
                    )}
                    {selectedNode.kind}
                  </Badge>
                  <h2 className="break-words text-base font-semibold text-foreground">
                    {selectedNode.label}
                  </h2>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={() => setSelectedNodeId(null)}
                >
                  Close
                </Button>
              </div>

              {selectedNode.content && (
                <div className="space-y-3">
                  {selectedNode.content.description && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {selectedNode.content.description}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={() => actions.openDetail(selectedNode.content!)}
                    >
                      <FileText className="h-3.5 w-3.5" /> Open details
                    </Button>
                    {selectedNode.content.status === "ready" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          navigate(`/ask?q=${encodeURIComponent(`Tell me about "${selectedNode.content!.title}"`)}`)
                        }
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Ask AI
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {selectedNode.folder && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => navigate(`/library?folder=${selectedNode.folder!._id}`)}
                >
                  <FolderIcon className="h-3.5 w-3.5" /> Open folder in library
                </Button>
              )}

              {selectedNode.kind === "tag" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    navigate(`/library?tag=${encodeURIComponent(selectedNode.label.slice(1))}`)
                  }
                >
                  <Hash className="h-3.5 w-3.5" /> Filter library by tag
                </Button>
              )}

              <div className="space-y-2 border-t border-border/70 pt-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Connected ({neighborNodes.length})
                </h3>
                {neighborNodes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No folder or tag connections yet.
                  </p>
                ) : (
                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {neighborNodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setSelectedNodeId(n.id)}
                        className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-secondary/35 px-2.5 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:text-foreground"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: n.color }}
                        />
                        <span className="truncate font-medium">{n.label}</span>
                        <span className="ml-auto text-[10px] capitalize text-muted-foreground">
                          {n.kind}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Drawers & Dialogs */}
      <ContentDetailDrawer
        item={actions.selectedItem}
        open={actions.detailOpen}
        onOpenChange={actions.setDetailOpen}
        folder={actions.selectedItem?.folder ? folderMap.get(actions.selectedItem.folder) || null : null}
        onEdit={(item) => {
          actions.setDetailOpen(false);
          actions.setEditingItem(item);
        }}
        onShare={(item) => actions.setSharingItem(item)}
        onDelete={(item) => actions.setDeletingItem(item)}
        onToggleFavorite={actions.handleToggleFavorite}
        onDownload={actions.handleDownload}
        onCancel={actions.handleCancel}
        onRetry={actions.handleRetry}
      />

      <EditContentDialog
        open={Boolean(actions.editingItem)}
        onOpenChange={(next) => !next && actions.setEditingItem(null)}
        content={actions.editingItem}
        folders={folders}
        onSaved={actions.syncUpdatedItem}
      />

      <ShareContentDialog
        open={Boolean(actions.sharingItem)}
        onOpenChange={(next) => !next && actions.setSharingItem(null)}
        item={actions.sharingItem}
        onUpdated={actions.syncUpdatedItem}
      />

      <ConfirmDialog
        open={Boolean(actions.deletingItem)}
        onOpenChange={(next) => !next && actions.setDeletingItem(null)}
        title={`Delete "${actions.deletingItem?.title || "item"}"?`}
        description="This permanently removes the item and its indexed vectors from your Second Brain."
        confirmLabel="Delete"
        destructive
        loading={actions.deleteBusy}
        onConfirm={actions.confirmDelete}
      />
    </div>
  );
};

export default KnowledgeGraph;
