import { ExternalLink } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import {
  isSafeExternalHref,
  parseWikiMarkdown,
  resolveWikiLinkTarget,
  type InlineToken
} from '@/lib/markdown';
import type { GraphNode } from '@/types';

interface MarkdownPageViewProps {
  markdown: string;
  path: string;
  nodes: GraphNode[];
  onNavigateNode: (id: string) => void;
}

function InlineTokens({
  tokens,
  currentPath,
  nodes,
  onNavigateNode
}: {
  tokens: InlineToken[];
  currentPath: string;
  nodes: GraphNode[];
  onNavigateNode: (id: string) => void;
}) {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.type === 'text') return <Fragment key={index}>{token.value}</Fragment>;
        if (token.type === 'strong') return <strong key={index}>{token.value}</strong>;
        if (token.type === 'em') return <em key={index}>{token.value}</em>;
        if (token.type === 'code') return <code key={index}>{token.value}</code>;
        if (token.type === 'wikilink') {
          const resolvedId = resolveWikiLinkTarget(token.target, currentPath, nodes);
          if (resolvedId) {
            return (
              <button
                key={index}
                type="button"
                className="md-wikilink"
                onClick={() => onNavigateNode(resolvedId)}
              >
                {token.label}
              </button>
            );
          }
          return (
            <span key={index} className="md-wikilink-unresolved" title={token.target}>
              {token.label}
            </span>
          );
        }
        if (isSafeExternalHref(token.href)) {
          return (
            <a
              key={index}
              href={token.href}
              target="_blank"
              rel="noopener noreferrer"
              className="md-external-link"
            >
              {token.label}
              <ExternalLink aria-hidden="true" />
            </a>
          );
        }
        const resolvedId = resolveWikiLinkTarget(token.href, currentPath, nodes);
        if (resolvedId) {
          return (
            <button
              key={index}
              type="button"
              className="md-wikilink"
              onClick={() => onNavigateNode(resolvedId)}
            >
              {token.label}
            </button>
          );
        }
        return <span key={index}>{token.label}</span>;
      })}
    </>
  );
}

export function MarkdownPageView({
  markdown,
  path,
  nodes,
  onNavigateNode
}: MarkdownPageViewProps) {
  const parsed = useMemo(() => parseWikiMarkdown(markdown), [markdown]);

  return (
    <article className="rendered-markdown">
      {parsed.blocks.map((block, index) => {
        if (block.type === 'heading') {
          const content = (
            <InlineTokens
              tokens={block.tokens}
              currentPath={path}
              nodes={nodes}
              onNavigateNode={onNavigateNode}
            />
          );
          if (block.level === 1) return <h1 key={index}>{content}</h1>;
          if (block.level === 2) return <h2 key={index}>{content}</h2>;
          if (block.level === 3) return <h3 key={index}>{content}</h3>;
          return <h4 key={index}>{content}</h4>;
        }
        if (block.type === 'paragraph') {
          return (
            <p key={index}>
              <InlineTokens
                tokens={block.tokens}
                currentPath={path}
                nodes={nodes}
                onNavigateNode={onNavigateNode}
              />
            </p>
          );
        }
        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <InlineTokens
                    tokens={item}
                    currentPath={path}
                    nodes={nodes}
                    onNavigateNode={onNavigateNode}
                  />
                </li>
              ))}
            </ListTag>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={index} className="md-table-wrap">
              <table>
                <thead>
                  <tr>
                    {block.headers.map((cell, cellIndex) => (
                      <th key={cellIndex}>
                        <InlineTokens
                          tokens={cell}
                          currentPath={path}
                          nodes={nodes}
                          onNavigateNode={onNavigateNode}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>
                          <InlineTokens
                            tokens={cell}
                            currentPath={path}
                            nodes={nodes}
                            onNavigateNode={onNavigateNode}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === 'code') {
          return (
            <pre key={index} className="md-code-block">
              <code>{block.content}</code>
            </pre>
          );
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote key={index}>
              <InlineTokens
                tokens={block.tokens}
                currentPath={path}
                nodes={nodes}
                onNavigateNode={onNavigateNode}
              />
            </blockquote>
          );
        }
        return <hr key={index} />;
      })}
    </article>
  );
}
