/**
 * Minimal UI Surface Plugin (atlasApi: 1).
 * Drop this folder into `plugins/` and run `npm run build:site` to mount it as a live tab!
 */
export function activate(ctx) {
  return {
    mount(container, context) {
      const box = document.createElement('section');
      box.className = 'hello-surface-box';
      container.append(box);

      function render(ds) {
        const top3 = (ds?.rankings || []).slice(0, 3);
        box.innerHTML = `
          <h3>Hello from a Custom Atlas UI Plugin!</h3>
          <p>Top 3 hottest IT &amp; Security mechanisms right now:</p>
          <ol>${top3.map(r => `<li><button data-id="${r.termId}">${r.name} (#${r.rank}, Heat ${r.composite})</button></li>`).join('')}</ol>
        `;
        box.querySelectorAll('button[data-id]').forEach(btn => {
          btn.addEventListener('click', () => ctx.navigate?.('dictionary', { termId: btn.dataset.id }));
        });
      }

      render(context.dataset);
      return {
        update(next) { render(next.dataset); },
        dispose() { box.remove(); },
      };
    },
  };
}
