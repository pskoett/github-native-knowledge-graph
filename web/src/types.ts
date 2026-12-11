export interface GraphNode {
  id: string;
  kind: string;
  title: string;
  pageKey: string;
  aliases: string[];
  scope: string;
  status: string | null;
  confidence: string | null;
  owner: string | null;
  reviewBy: string | null;
  updatedAt: string | null;
  summary: string;
  sources: string[];
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  source: {
    pageKey: string;
    path: string;
    field: string;
  };
}

export interface GraphProjection {
  schemaVersion: 4;
  revision: {
    commitSha: string;
    committedAt: string | null;
  };
  counts: {
    nodes: number;
    edges: number;
    typedRelations: number;
    wikilinks: number;
  };
  facets: {
    kinds: string[];
    scopes: string[];
    statuses: string[];
    owners: string[];
    relations: string[];
  };
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface WikiPage {
  path: string;
  markdown: string;
}
