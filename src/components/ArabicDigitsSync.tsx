import { useEffect } from 'react';
import { toArabicDigits } from '../utils/riyadhTime';

const SKIP_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'PATH',
  'RECT',
  'CIRCLE',
  'LINE',
  'POLYLINE',
  'POLYGON',
]);

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.tagName === 'svg' || curr.closest?.('svg')) return true;
    if (curr.getAttribute('data-keep-latin-digits') === 'true') return true;
    curr = curr.parentElement;
  }
  return false;
}

function convertTextNode(node: Text) {
  const raw = node.nodeValue;
  if (!raw || !/\d/.test(raw)) return;
  if (shouldSkipElement(node.parentElement)) return;
  const converted = toArabicDigits(raw);
  if (converted !== raw) {
    node.nodeValue = converted;
  }
}

function convertSubtree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    convertTextNode(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (shouldSkipElement(el)) return;

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !/\d/.test(node.nodeValue)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (shouldSkipElement(node.parentElement)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  for (const n of nodes) {
    convertTextNode(n);
  }
}

/**
 * Ensures all rendered UI text displays Arabic-Indic digits (٠-٩)
 * without altering form inputs, API payloads, database values, or
 * elements explicitly marked with data-keep-latin-digits="true" (usernames/emails).
 */
export function ArabicDigitsSync() {
  useEffect(() => {
    convertSubtree(document.body);

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          convertTextNode(mutation.target as Text);
        } else if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => convertSubtree(node));
        }
      }
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, []);

  return null;
}
