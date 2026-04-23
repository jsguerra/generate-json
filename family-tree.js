// ─── Helpers ───
function esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function extractYear(dateStr) {
  if (!dateStr || dateStr === '_____') return null;
  const m = dateStr.match(/\d{4}/);
  return m ? parseInt(m[0], 10) : null;
}

// ─── Render tree ───
const MARRIAGE_1_COUNT = 8;

function renderPerson(p, marriageBranch) {
  const li = document.createElement('li');
  if (marriageBranch) li.classList.add(marriageBranch);

  // Toggle button (if has children)
  if (p.children && p.children.length > 0) {
    const toggleEl = document.createElement('span');
    toggleEl.className = 'toggle';
    toggleEl.textContent = '\u25BC';
    toggleEl.addEventListener('click', () => {
      const childUl = li.querySelector(':scope > ul');
      if (childUl) {
        const collapsed = childUl.style.display === 'none';
        childUl.style.display = collapsed ? '' : 'none';
        toggleEl.textContent = collapsed ? '\u25BC' : '\u25B6';
      }
    });
    li.appendChild(toggleEl);
  }

  // Person text
  const span = document.createElement('span');
  span.className = 'person-entry';

  let html = '<span class="person-name">' + esc(p.name) + '</span>';
  if (p.birth) html += '<span class="person-detail">Born: ' + esc(p.birth) + '</span>';
  if (p.death) html += '<span class="person-detail">Died: ' + esc(p.death) + '</span>';

  if (p.marriages && p.marriages.length > 0) {
    for (const m of p.marriages) {
      let mText = 'Married';
      if (m.date) mText += ' ' + esc(m.date);
      if (m.spouse) mText += ' \u2014 ' + esc(m.spouse);
      if (m.spouseBirth) mText += ' (b. ' + esc(m.spouseBirth) + ')';
      if (m.spouseDeath) mText += ' (d. ' + esc(m.spouseDeath) + ')';
      html += '<span class="marriage">' + mText + '</span>';
    }
  }

  span.innerHTML = html;
  li.appendChild(span);

  // Children
  if (p.children && p.children.length > 0) {
    const childUl = document.createElement('ul');
    const isRoot = p.name === 'Ignacio Guerra Canamar' && p.birth === '6 Nov 1633';
    p.children.forEach((child, idx) => {
      let branch = marriageBranch;
      if (isRoot) {
        branch = idx < MARRIAGE_1_COUNT ? 'marriage-1' : 'marriage-2';
      }
      childUl.appendChild(renderPerson(child, branch));
    });
    li.appendChild(childUl);
  }

  return li;
}

// ─── Search ───
function search(treeEl, nameInput, yearFromInput, yearToInput, resultCountEl) {
  const nameQuery = nameInput.value.trim().toLowerCase();
  const yearFrom = yearFromInput.value ? parseInt(yearFromInput.value, 10) : null;
  const yearTo = yearToInput.value ? parseInt(yearToInput.value, 10) : null;
  const hasFilter = nameQuery || yearFrom !== null || yearTo !== null;

  // Remove previous highlights
  treeEl.querySelectorAll('.highlight').forEach(el => {
    const parent = el.parentNode;
    parent.replaceChild(document.createTextNode(el.textContent), el);
    parent.normalize();
  });

  if (!hasFilter) {
    treeEl.querySelectorAll('li').forEach(li => li.classList.remove('hidden'));
    resultCountEl.textContent = '';
    return;
  }

  const allLis = treeEl.querySelectorAll('li');
  const matchSet = new Set();

  allLis.forEach(li => {
    const entry = li.querySelector(':scope > .person-entry');
    if (!entry) return;

    let nameMatch = true;
    let yearMatch = true;

    if (nameQuery) {
      const nameEl = entry.querySelector('.person-name');
      nameMatch = nameEl && nameEl.textContent.toLowerCase().includes(nameQuery);
    }

    if (yearFrom !== null || yearTo !== null) {
      const allText = entry.textContent;
      const yearMatches = allText.match(/\d{4}/g);
      if (yearMatches) {
        const years = yearMatches.map(Number);
        yearMatch = years.some(y => {
          if (yearFrom !== null && y < yearFrom) return false;
          if (yearTo !== null && y > yearTo) return false;
          return true;
        });
      } else {
        yearMatch = false;
      }
    }

    if (nameMatch && yearMatch) {
      matchSet.add(li);
    }
  });

  // Show ancestors and direct children of matches
  const visibleSet = new Set();

  function markAncestorsVisible(li) {
    let el = li;
    while (el) {
      if (el.tagName === 'LI') visibleSet.add(el);
      el = el.parentElement;
    }
  }

  function markDescendantsVisible(li) {
    li.querySelectorAll(':scope > ul > li').forEach(child => visibleSet.add(child));
  }

  matchSet.forEach(li => {
    markAncestorsVisible(li);
    markDescendantsVisible(li);
  });

  allLis.forEach(li => {
    li.classList.toggle('hidden', !visibleSet.has(li));
  });

  // Expand ancestors of matches
  matchSet.forEach(li => {
    let el = li.parentElement;
    while (el) {
      if (el.tagName === 'UL') el.style.display = '';
      if (el.tagName === 'LI') {
        const toggle = el.querySelector(':scope > .toggle');
        if (toggle) toggle.textContent = '\u25BC';
      }
      el = el.parentElement;
    }
  });

  // Highlight matching name text
  if (nameQuery) {
    matchSet.forEach(li => {
      const nameEl = li.querySelector(':scope > .person-entry .person-name');
      if (!nameEl) return;
      const text = nameEl.textContent;
      const idx = text.toLowerCase().indexOf(nameQuery);
      if (idx === -1) return;
      const before = text.substring(0, idx);
      const match = text.substring(idx, idx + nameQuery.length);
      const after = text.substring(idx + nameQuery.length);
      nameEl.innerHTML = esc(before) + '<span class="highlight">' + esc(match) + '</span>' + esc(after);
    });
  }

  resultCountEl.textContent = matchSet.size + ' match' + (matchSet.size !== 1 ? 'es' : '') + ' found';
}

// ─── Per-marriage expand/collapse ───
function toggleMarriageBranch(treeEl, className, btnId) {
  const btn = document.getElementById(btnId);
  const branchLis = treeEl.querySelectorAll('li.' + className);
  if (branchLis.length === 0) return;

  const firstChildUl = branchLis[0].querySelector(':scope > ul');
  const isExpanded = !firstChildUl || firstChildUl.style.display !== 'none';

  branchLis.forEach(li => {
    li.querySelectorAll('ul').forEach(ul => ul.style.display = isExpanded ? 'none' : '');
    li.querySelectorAll('.toggle').forEach(t => t.textContent = isExpanded ? '\u25B6' : '\u25BC');
    const directUl = li.querySelector(':scope > ul');
    if (directUl) directUl.style.display = isExpanded ? 'none' : '';
    const directToggle = li.querySelector(':scope > .toggle');
    if (directToggle) directToggle.textContent = isExpanded ? '\u25B6' : '\u25BC';
  });
  btn.innerHTML = isExpanded ? '&#9654;' : '&#9660;';
}

// ─── Init ───
async function init() {
  const resp = await fetch('ignacio_guerra_canamar.json');
  const data = await resp.json();

  const treeEl = document.getElementById('tree');
  const nameInput = document.getElementById('nameSearch');
  const yearFromInput = document.getElementById('yearFrom');
  const yearToInput = document.getElementById('yearTo');
  const resultCountEl = document.getElementById('resultCount');

  // Build tree
  const rootUl = document.createElement('ul');
  for (const person of data) {
    rootUl.appendChild(renderPerson(person, null));
  }
  treeEl.appendChild(rootUl);

  // Search
  const doSearch = () => search(treeEl, nameInput, yearFromInput, yearToInput, resultCountEl);

  let debounceTimer = null;
  const debouncedSearch = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(doSearch, 150);
  };

  document.getElementById('btnClear').addEventListener('click', () => {
    nameInput.value = '';
    yearFromInput.value = '';
    yearToInput.value = '';
    doSearch();
  });

  [nameInput, yearFromInput, yearToInput].forEach(el => {
    el.addEventListener('input', debouncedSearch);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
  });

  // Expand / Collapse all
  document.getElementById('btnExpandAll').addEventListener('click', () => {
    treeEl.querySelectorAll('ul').forEach(ul => ul.style.display = '');
    treeEl.querySelectorAll('.toggle').forEach(t => t.textContent = '\u25BC');
    document.getElementById('btnToggleM1').innerHTML = '&#9660;';
    document.getElementById('btnToggleM2').innerHTML = '&#9660;';
  });

  document.getElementById('btnCollapseAll').addEventListener('click', () => {
    treeEl.querySelectorAll('li > ul').forEach(ul => ul.style.display = 'none');
    treeEl.querySelectorAll('.toggle').forEach(t => t.textContent = '\u25B6');
    const rootChildren = treeEl.querySelector(':scope > ul');
    if (rootChildren) rootChildren.style.display = '';
    document.getElementById('btnToggleM1').innerHTML = '&#9654;';
    document.getElementById('btnToggleM2').innerHTML = '&#9654;';
  });

  // Per-marriage toggles
  document.getElementById('btnToggleM1').addEventListener('click', () => {
    toggleMarriageBranch(treeEl, 'marriage-1', 'btnToggleM1');
  });
  document.getElementById('btnToggleM2').addEventListener('click', () => {
    toggleMarriageBranch(treeEl, 'marriage-2', 'btnToggleM2');
  });
}

init();
