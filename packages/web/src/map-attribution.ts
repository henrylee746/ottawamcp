/**
 * The map tiles credit OpenStreetMap in English only, in a sentence the map library takes from the tile server.
 * On a French page, translates its one phrase, each time the library writes it again.
 */
export function translateAttribution(container: HTMLElement): () => void {
  if (!document.documentElement.lang.startsWith('fr')) return () => {};
  const translate = () => {
    for (const credits of container.querySelectorAll('.maplibregl-ctrl-attrib-inner')) {
      for (const node of credits.childNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent?.includes('Data from')) node.textContent = node.textContent.replace(/Data from\s*/, 'Données d’');
      }
    }
  };
  const observer = new MutationObserver(translate);
  observer.observe(container, { childList: true, subtree: true });
  translate();
  return () => observer.disconnect();
}
