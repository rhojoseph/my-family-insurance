// 보험 정리 대시보드 - 메인 진입점
import { store } from './src/data/store.js';
import { parseExcelFile } from './src/data/parser.js';

// ── Category Color Map ──
const CATEGORY_COLORS = {
  '사망보장': { bg: 'rgba(239,68,68,0.15)', color: '#fca5a5', bar: '#ef4444' },
  '후유장해': { bg: 'rgba(249,115,22,0.15)', color: '#fdba74', bar: '#f97316' },
  '암 진단': { bg: 'rgba(236,72,153,0.15)', color: '#f9a8d4', bar: '#ec4899' },
  '암 치료': { bg: 'rgba(244,63,94,0.15)', color: '#fda4af', bar: '#f43f5e' },
  '뇌질환': { bg: 'rgba(139,92,246,0.15)', color: '#c4b5fd', bar: '#8b5cf6' },
  '심장질환': { bg: 'rgba(239,68,68,0.15)', color: '#fca5a5', bar: '#ef4444' },
  '진단비': { bg: 'rgba(6,182,212,0.15)', color: '#67e8f9', bar: '#06b6d4' },
  '수술비': { bg: 'rgba(16,185,129,0.15)', color: '#6ee7b7', bar: '#10b981' },
  '입원비': { bg: 'rgba(59,130,246,0.15)', color: '#93c5fd', bar: '#3b82f6' },
  '통원비': { bg: 'rgba(99,102,241,0.15)', color: '#a5b4fc', bar: '#6366f1' },
  '자동차보험': { bg: 'rgba(245,158,11,0.15)', color: '#fcd34d', bar: '#f59e0b' },
  '기타보장': { bg: 'rgba(100,116,139,0.15)', color: '#cbd5e1', bar: '#64748b' },
};

const INSURER_COLORS = {
  'DB손해보험': { bg: '#1a6b3c', color: '#4ade80' },
  '현대해상화재보험': { bg: '#1e40af', color: '#60a5fa' },
  '삼성생명보험': { bg: '#0e4da4', color: '#60a5fa' },
};

const AVATAR_COLORS = [
  'linear-gradient(135deg, #6366f1, #8b5cf6)',
  'linear-gradient(135deg, #ec4899, #f43f5e)',
  'linear-gradient(135deg, #06b6d4, #3b82f6)',
  'linear-gradient(135deg, #10b981, #06b6d4)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #8b5cf6, #ec4899)',
];

// ── State ──
let isHospitalMode = false;
let hospitalFilter = '전체';
let searchQuery = '';
let expandedPolicies = new Set();

// ── Format Helpers ──
function formatAmount(amount) {
  if (amount >= 100000000) {
    const eok = amount / 100000000;
    return eok % 1 === 0 ? `${eok}억` : `${eok.toFixed(1)}억`;
  }
  if (amount >= 10000) {
    const man = amount / 10000;
    return man % 1 === 0 ? `${man.toLocaleString()}만` : `${man.toFixed(0).toLocaleString()}만`;
  }
  return amount.toLocaleString() + '원';
}

function formatAmountFull(amount) {
  return amount.toLocaleString() + '원';
}

function getInsurerColor(insurer) {
  return INSURER_COLORS[insurer] || { bg: '#374151', color: '#9ca3af' };
}

function getInsurerInitial(insurer) {
  if (insurer.includes('DB')) return 'DB';
  if (insurer.includes('현대')) return '현대';
  if (insurer.includes('삼성')) return '삼성';
  return insurer.charAt(0);
}

function getCategoryColor(cat) {
  return CATEGORY_COLORS[cat] || CATEGORY_COLORS['기타보장'];
}

// ── Toast ──
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'toastOut 0.3s forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ══════════════════════════════════
//  GROUP LIST RENDERING
// ══════════════════════════════════
function renderGroupList() {
  const list = document.getElementById('group-list');
  const groups = store.getGroups();

  list.innerHTML = groups.map(g => {
    const isActive = g.id === store.currentGroup;
    const isLocked = !g.unlocked && g.passwordHash;
    const hasPassword = !!g.passwordHash;

    return `
      <div class="group-item ${isActive ? 'active' : ''} ${isLocked ? 'locked' : ''}" data-group-id="${g.id}">
        <div class="group-emoji">${g.emoji}</div>
        <div class="group-info">
          <div class="group-name">
            ${g.name}
            ${hasPassword ? `<span class="lock-icon">${isLocked ? '🔒' : '🔓'}</span>` : ''}
          </div>
          <div class="group-member-count">${isLocked ? '잠김' : `${g.members.length}명`}</div>
        </div>
        <div class="group-actions">
          ${hasPassword && !isLocked ? `
            <button class="group-action-btn lock-btn" data-lock="${g.id}" title="잠금">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
              </svg>
            </button>
          ` : ''}
          <button class="group-action-btn" data-edit="${g.id}" title="편집">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>
            </svg>
          </button>
        </div>
      </div>
    `;
  }).join('');

  // Events
  list.querySelectorAll('.group-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.group-action-btn')) return;
      const groupId = el.dataset.groupId;
      const group = store.getGroup(groupId);
      if (group.passwordHash && !group.unlocked) {
        showPasswordModal(groupId);
      } else {
        store.setCurrentGroup(groupId);
      }
    });
  });

  list.querySelectorAll('[data-lock]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      store.lockGroup(btn.dataset.lock);
      showToast('그룹이 잠금되었습니다.', 'info');
    });
  });

  list.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const groupId = btn.dataset.edit;
      const group = store.getGroup(groupId);
      if (group.passwordHash && !group.unlocked) {
        showToast('그룹을 잠금 해제한 후 편집할 수 있습니다.', 'error');
        return;
      }
      showGroupModal(groupId);
    });
  });
}

// ══════════════════════════════════
//  PASSWORD MODAL
// ══════════════════════════════════
function showPasswordModal(groupId) {
  const group = store.getGroup(groupId);
  if (!group) return;

  const modal = document.getElementById('password-modal');
  const title = document.getElementById('pw-modal-title');
  const desc = document.getElementById('pw-modal-desc');
  const input = document.getElementById('pw-input');
  const error = document.getElementById('pw-error');
  const submitBtn = document.getElementById('pw-submit');
  const cancelBtn = document.getElementById('pw-cancel');
  const closeBtn = document.getElementById('pw-modal-close');
  const backdrop = document.getElementById('pw-backdrop');

  title.textContent = `🔒 ${group.emoji} ${group.name}`;
  desc.textContent = '이 가정 그룹은 비밀번호로 보호되어 있습니다.';
  input.value = '';
  error.style.display = 'none';
  modal.style.display = 'flex';
  setTimeout(() => input.focus(), 100);

  const cleanup = () => {
    modal.style.display = 'none';
    submitBtn.replaceWith(submitBtn.cloneNode(true));
    cancelBtn.replaceWith(cancelBtn.cloneNode(true));
    closeBtn.replaceWith(closeBtn.cloneNode(true));
    backdrop.replaceWith(backdrop.cloneNode(true));
    input.removeEventListener('keydown', onKeydown);
  };

  const onSubmit = async () => {
    const pw = input.value;
    if (!pw) {
      error.textContent = '비밀번호를 입력해주세요.';
      error.style.display = 'block';
      return;
    }
    const ok = await store.unlockGroup(groupId, pw);
    if (ok) {
      cleanup();
      showToast(`${group.name} 잠금이 해제되었습니다!`, 'success');
    } else {
      error.textContent = '비밀번호가 일치하지 않습니다.';
      error.style.display = 'block';
      input.value = '';
      input.focus();
    }
  };

  const onCancel = () => cleanup();

  const onKeydown = (e) => {
    if (e.key === 'Enter') onSubmit();
    if (e.key === 'Escape') onCancel();
  };

  document.getElementById('pw-submit').addEventListener('click', onSubmit);
  document.getElementById('pw-cancel').addEventListener('click', onCancel);
  document.getElementById('pw-modal-close').addEventListener('click', onCancel);
  document.getElementById('pw-backdrop').addEventListener('click', onCancel);
  input.addEventListener('keydown', onKeydown);
}

// ══════════════════════════════════
//  GROUP CREATE/EDIT MODAL
// ══════════════════════════════════
function showGroupModal(editGroupId = null) {
  const isEdit = !!editGroupId;
  const group = isEdit ? store.getGroup(editGroupId) : null;

  const modal = document.getElementById('group-modal');
  const title = document.getElementById('grp-modal-title');
  const nameInput = document.getElementById('grp-name');
  const pwInput = document.getElementById('grp-password');
  const pwConfirm = document.getElementById('grp-password-confirm');
  const pwError = document.getElementById('grp-pw-error');
  const submitBtn = document.getElementById('grp-submit');
  const cancelBtn = document.getElementById('grp-cancel');
  const closeBtn = document.getElementById('grp-modal-close');
  const deleteBtn = document.getElementById('grp-delete');
  const backdrop = document.getElementById('grp-backdrop');

  title.textContent = isEdit ? '가정 그룹 편집' : '새 가정 그룹 만들기';
  submitBtn.textContent = isEdit ? '저장' : '만들기';
  nameInput.value = isEdit ? group.name : '';
  pwInput.value = '';
  pwConfirm.value = '';
  pwError.style.display = 'none';
  deleteBtn.style.display = isEdit ? 'block' : 'none';

  // Emoji picker
  let selectedEmoji = isEdit ? group.emoji : '🏠';
  const emojiButtons = document.querySelectorAll('.emoji-btn');
  emojiButtons.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.emoji === selectedEmoji);
    const handler = () => {
      selectedEmoji = btn.dataset.emoji;
      emojiButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    };
    btn.onclick = handler;
  });

  modal.style.display = 'flex';
  setTimeout(() => nameInput.focus(), 100);

  const cleanup = () => {
    modal.style.display = 'none';
    // Remove event listeners by cloning
    submitBtn.replaceWith(submitBtn.cloneNode(true));
    cancelBtn.replaceWith(cancelBtn.cloneNode(true));
    closeBtn.replaceWith(closeBtn.cloneNode(true));
    deleteBtn.replaceWith(deleteBtn.cloneNode(true));
    backdrop.replaceWith(backdrop.cloneNode(true));
  };

  const onSubmit = async () => {
    const name = nameInput.value.trim();
    if (!name) {
      pwError.textContent = '그룹 이름을 입력해주세요.';
      pwError.style.display = 'block';
      return;
    }
    const pw = pwInput.value;
    const pwC = pwConfirm.value;

    if (pw && pw !== pwC) {
      pwError.textContent = '비밀번호가 일치하지 않습니다.';
      pwError.style.display = 'block';
      return;
    }

    if (isEdit) {
      await store.updateGroup(editGroupId, name, selectedEmoji, pw || (pw === '' ? null : undefined));
      showToast(`${name} 그룹이 수정되었습니다.`, 'success');
    } else {
      await store.createGroup(name, selectedEmoji, pw || null);
      showToast(`${name} 그룹이 생성되었습니다!`, 'success');
    }
    cleanup();
  };

  const onDelete = () => {
    if (confirm(`"${group.name}" 그룹과 모든 구성원 데이터를 삭제하시겠습니까?`)) {
      store.deleteGroup(editGroupId);
      showToast(`${group.name} 그룹이 삭제되었습니다.`, 'info');
      cleanup();
    }
  };

  const onCancel = () => cleanup();

  document.getElementById('grp-submit').addEventListener('click', onSubmit);
  document.getElementById('grp-cancel').addEventListener('click', onCancel);
  document.getElementById('grp-modal-close').addEventListener('click', onCancel);
  document.getElementById('grp-backdrop').addEventListener('click', onCancel);
  document.getElementById('grp-delete').addEventListener('click', onDelete);
}

// ══════════════════════════════════
//  MEMBER LIST
// ══════════════════════════════════
function renderMemberList() {
  const list = document.getElementById('member-list');
  const currentGroup = store.getCurrentGroup();

  if (!currentGroup || (!currentGroup.unlocked && currentGroup.passwordHash)) {
    list.innerHTML = `<div style="font-size:0.8rem; color: var(--text-muted); text-align: center; padding: 8px;">
      그룹을 선택하거나 잠금 해제해주세요
    </div>`;
    return;
  }

  const members = store.getMembers();
  if (members.length === 0) {
    list.innerHTML = `<div style="font-size:0.8rem; color: var(--text-muted); text-align: center; padding: 8px;">
      엑셀 파일을 업로드하여<br>구성원을 추가하세요
    </div>`;
    return;
  }

  list.innerHTML = members.map((name, i) => {
    const data = store.getMemberData(name);
    const pCount = data ? data.policies.length : 0;
    const isActive = name === store.currentMember;
    const avatarColor = AVATAR_COLORS[i % AVATAR_COLORS.length];

    return `
      <div class="member-item ${isActive ? 'active' : ''}" data-name="${name}">
        <div class="member-avatar" style="background: ${avatarColor}">${name.charAt(0)}</div>
        <div class="member-info">
          <div class="member-name">${name}</div>
          <div class="member-count">보험 ${pCount}건</div>
        </div>
        <button class="member-remove" data-remove="${name}" title="삭제">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.member-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.member-remove')) return;
      store.setCurrentMember(el.dataset.name);
    });
  });

  list.querySelectorAll('.member-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const name = btn.dataset.remove;
      if (confirm(`"${name}" 구성원의 모든 보험 데이터를 삭제하시겠습니까?`)) {
        store.removeMember(name);
        showToast(`${name} 구성원이 삭제되었습니다.`, 'info');
      }
    });
  });
}

// ── Render Top Bar ──
function renderTopBar() {
  const info = document.getElementById('current-member-info');
  const currentGroup = store.getCurrentGroup();
  const data = store.getCurrentMemberData();

  if (!currentGroup || (!currentGroup.unlocked && currentGroup.passwordHash)) {
    info.innerHTML = '<h1>보험 정리 대시보드</h1>';
    return;
  }

  if (!data) {
    info.innerHTML = `<h1>${currentGroup.emoji} ${currentGroup.name}</h1>`;
    return;
  }

  const totalCoverages = data.policies.reduce((s, p) => s + p.coverages.length, 0);
  info.innerHTML = `
    <h1>${data.name}님의 보험</h1>
    <span class="badge">보장 ${totalCoverages}건</span>
  `;
}

// ══════════════════════════════════
//  DASHBOARD
// ══════════════════════════════════
function renderDashboard() {
  const container = document.getElementById('dashboard-content');
  const currentGroup = store.getCurrentGroup();

  // Check if group is locked
  if (currentGroup && currentGroup.passwordHash && !currentGroup.unlocked) {
    container.innerHTML = `
      <div class="locked-screen">
        <div class="lock-big">🔒</div>
        <h2>${currentGroup.emoji} ${currentGroup.name}</h2>
        <p>이 가정 그룹은 비밀번호로 보호되어 있습니다.<br>비밀번호를 입력하여 잠금을 해제하세요.</p>
        <button class="unlock-btn" id="unlock-main-btn">잠금 해제</button>
      </div>
    `;
    container.querySelector('#unlock-main-btn')?.addEventListener('click', () => {
      showPasswordModal(currentGroup.id);
    });
    return;
  }

  const data = store.getCurrentMemberData();

  if (!data) {
    container.innerHTML = `
      <div class="no-data">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
          <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 8v8"/><path d="M8 12h8"/>
        </svg>
        <h2>데이터가 없습니다</h2>
        <p>왼쪽 사이드바에서 엑셀 파일을 업로드하여 보험 데이터를 추가해주세요.</p>
      </div>
    `;
    return;
  }

  const stats = store.getStats();
  const query = searchQuery.toLowerCase().trim();

  let filteredPolicies = data.policies;
  if (query) {
    filteredPolicies = data.policies.map(p => ({
      ...p,
      coverages: p.coverages.filter(c =>
        c.category.toLowerCase().includes(query) ||
        c.name.toLowerCase().includes(query) ||
        p.insurer.toLowerCase().includes(query) ||
        p.policyName.toLowerCase().includes(query)
      )
    })).filter(p => p.coverages.length > 0);
  }

  container.innerHTML = `
    <div class="summary-grid">
      ${renderSummaryCards(stats)}
    </div>
    <div class="category-bar-section fade-in-up">
      <div class="section-title">
        <span class="icon" style="background: rgba(99,102,241,0.15);">📊</span>
        보장 카테고리별 분석
      </div>
      <div class="bar-chart">
        ${renderBarChart(stats.categories)}
      </div>
    </div>
    <div>
      <div class="section-title">
        <span class="icon" style="background: rgba(6,182,212,0.15);">🏷️</span>
        카테고리별 보장 요약
      </div>
      <div class="category-grid">
        ${renderCategoryCards(stats.categories)}
      </div>
    </div>
    <div>
      <div class="section-title">
        <span class="icon" style="background: rgba(16,185,129,0.15);">📋</span>
        보험별 상세 보장 내역
        ${query ? `<span style="font-size:0.78rem;color:var(--text-muted);font-weight:400;margin-left:auto;">"${searchQuery}" 검색 결과</span>` : ''}
      </div>
      <div class="policy-cards">
        ${filteredPolicies.map((p, i) => renderPolicyCard(p, i)).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('.policy-header').forEach(header => {
    header.addEventListener('click', () => {
      const card = header.closest('.policy-card');
      const idx = card.dataset.index;
      if (expandedPolicies.has(idx)) {
        expandedPolicies.delete(idx);
        card.classList.remove('expanded');
      } else {
        expandedPolicies.add(idx);
        card.classList.add('expanded');
      }
    });
  });

  requestAnimationFrame(() => {
    container.querySelectorAll('.bar-fill').forEach(bar => {
      const w = bar.dataset.width;
      bar.style.width = w + '%';
    });
  });
}

function renderSummaryCards(stats) {
  return `
    <div class="summary-card fade-in-up">
      <div class="card-icon">🛡️</div>
      <div class="card-value">${stats.policyCount}</div>
      <div class="card-label">가입 보험 수</div>
    </div>
    <div class="summary-card fade-in-up">
      <div class="card-icon">📑</div>
      <div class="card-value">${stats.totalCoverages}</div>
      <div class="card-label">총 보장 항목</div>
    </div>
    <div class="summary-card fade-in-up">
      <div class="card-icon">💰</div>
      <div class="card-value">${formatAmount(stats.maxCoverage)}</div>
      <div class="card-label">최대 보장금액</div>
    </div>
    <div class="summary-card fade-in-up">
      <div class="card-icon">📊</div>
      <div class="card-value">${Object.keys(stats.categories).length}</div>
      <div class="card-label">보장 카테고리</div>
    </div>
  `;
}

function renderBarChart(categories) {
  const sorted = Object.entries(categories).sort((a, b) => b[1].totalAmount - a[1].totalAmount);
  const maxAmount = sorted.length > 0 ? sorted[0][1].totalAmount : 1;
  return sorted.map(([cat, data]) => {
    const colors = getCategoryColor(cat);
    const pct = Math.max((data.totalAmount / maxAmount) * 100, 2);
    return `
      <div class="bar-item">
        <div class="bar-label">${cat}</div>
        <div class="bar-track">
          <div class="bar-fill" style="background: ${colors.bar}; width: 0%;" data-width="${pct.toFixed(1)}"></div>
        </div>
        <div class="bar-value" style="color: ${colors.color}">${formatAmount(data.totalAmount)}</div>
      </div>
    `;
  }).join('');
}

function renderCategoryCards(categories) {
  return Object.entries(categories)
    .sort((a, b) => b[1].totalAmount - a[1].totalAmount)
    .map(([cat, data], i) => {
      const colors = getCategoryColor(cat);
      return `
        <div class="category-card fade-in-up" style="animation-delay: ${i * 0.03}s">
          <div class="cat-color" style="background: ${colors.bar}"></div>
          <div class="cat-info">
            <div class="cat-name">${cat}</div>
            <div class="cat-count">${data.count}개 항목</div>
          </div>
          <div class="cat-amount" style="color: ${colors.color}">${formatAmount(data.totalAmount)}</div>
        </div>
      `;
    }).join('');
}

function renderPolicyCard(policy, index) {
  const iColor = getInsurerColor(policy.insurer);
  const initial = getInsurerInitial(policy.insurer);
  const totalAmount = policy.coverages.reduce((s, c) => s + c.amount, 0);
  const isExpanded = expandedPolicies.has(String(index));

  return `
    <div class="policy-card fade-in-up ${isExpanded ? 'expanded' : ''}" data-index="${index}" style="animation-delay: ${index * 0.05}s">
      <div class="policy-header">
        <div class="policy-insurer-badge" style="background: ${iColor.bg}">${initial}</div>
        <div class="policy-info">
          <div class="policy-insurer-name">${policy.insurer}</div>
          <div class="policy-name">${policy.policyName}</div>
        </div>
        <div class="policy-stats">
          <div class="policy-stat">
            <div class="policy-stat-value" style="color: ${iColor.color}">${policy.coverages.length}</div>
            <div class="policy-stat-label">보장항목</div>
          </div>
          <div class="policy-stat">
            <div class="policy-stat-value" style="color: #fbbf24">${formatAmount(totalAmount)}</div>
            <div class="policy-stat-label">총 보장</div>
          </div>
        </div>
        <div class="policy-toggle">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </div>
      </div>
      <div class="policy-body">
        <table class="coverage-table">
          <thead>
            <tr>
              <th>보장구분</th>
              <th>보장명</th>
              <th>상태</th>
              <th>보장금액</th>
            </tr>
          </thead>
          <tbody>
            ${policy.coverages.map(c => renderCoverageRow(c)).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderCoverageRow(coverage) {
  const catGroup = store.getCategoryGroup(coverage.category);
  const colors = getCategoryColor(catGroup);
  const isHighlight = coverage.amount >= 10000000;

  return `
    <tr>
      <td>
        <span class="coverage-category-badge" style="background: ${colors.bg}; color: ${colors.color}">${coverage.category}</span>
      </td>
      <td style="color: var(--text-secondary); max-width: 300px;">${coverage.name}</td>
      <td><span class="coverage-status">${coverage.status}</span></td>
      <td class="${isHighlight ? 'amount-highlight' : 'amount-text'}">${formatAmountFull(coverage.amount)}</td>
    </tr>
  `;
}

// ── Hospital Mode ──
function renderHospitalMode() {
  const container = document.getElementById('hospital-content');
  const currentGroup = store.getCurrentGroup();

  if (currentGroup && currentGroup.passwordHash && !currentGroup.unlocked) {
    container.innerHTML = `
      <div class="locked-screen">
        <div class="lock-big">🔒</div>
        <h2>${currentGroup.emoji} ${currentGroup.name}</h2>
        <p>잠금 해제가 필요합니다.</p>
        <button class="unlock-btn" id="unlock-hosp-btn">잠금 해제</button>
      </div>
    `;
    container.querySelector('#unlock-hosp-btn')?.addEventListener('click', () => {
      showPasswordModal(currentGroup.id);
    });
    return;
  }

  const data = store.getCurrentMemberData();
  if (!data) {
    container.innerHTML = '<div class="no-data"><h2>데이터가 없습니다</h2></div>';
    return;
  }

  const allCoverages = [];
  data.policies.forEach(p => {
    p.coverages.forEach(c => {
      allCoverages.push({
        ...c,
        insurer: p.insurer,
        policyName: p.policyName,
        categoryGroup: store.getCategoryGroup(c.category)
      });
    });
  });

  const groups = [...new Set(allCoverages.map(c => c.categoryGroup))];
  groups.sort();

  const filtered = hospitalFilter === '전체'
    ? allCoverages
    : allCoverages.filter(c => c.categoryGroup === hospitalFilter);

  filtered.sort((a, b) => b.amount - a.amount);

  container.innerHTML = `
    <div class="hospital-header">
      <h2>🏥 병원 방문 모드</h2>
      <p>${data.name}님의 보장 내역을 한눈에 확인하세요</p>
    </div>
    <div class="hospital-filter-bar">
      <button class="hospital-filter-btn ${hospitalFilter === '전체' ? 'active' : ''}" data-filter="전체">전체 (${allCoverages.length})</button>
      ${groups.map(g => {
        const count = allCoverages.filter(c => c.categoryGroup === g).length;
        return `<button class="hospital-filter-btn ${hospitalFilter === g ? 'active' : ''}" data-filter="${g}">${g} (${count})</button>`;
      }).join('')}
    </div>
    <div class="hospital-cards">
      ${filtered.map(c => {
        const colors = getCategoryColor(c.categoryGroup);
        return `
          <div class="hospital-card">
            <span class="hc-category" style="background: ${colors.bg}; color: ${colors.color};">${c.category}</span>
            <div class="hc-name">${c.name}</div>
            <div class="hc-insurer">${c.insurer} · ${c.policyName}</div>
            <div class="hc-amount">
              ${formatAmount(c.amount)}
              <span class="hc-amount-unit">(${formatAmountFull(c.amount)})</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('.hospital-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hospitalFilter = btn.dataset.filter;
      renderHospitalMode();
    });
  });
}

// ── Upload Handler ──
async function handleFileUpload(file) {
  if (!file) return;

  const currentGroup = store.getCurrentGroup();
  if (currentGroup && currentGroup.passwordHash && !currentGroup.unlocked) {
    showToast('그룹 잠금을 해제한 후 업로드해주세요.', 'error');
    return;
  }

  const validTypes = [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel'
  ];

  if (!validTypes.includes(file.type) && !file.name.match(/\.(xlsx|xls)$/i)) {
    showToast('엑셀 파일(.xlsx, .xls)만 업로드 가능합니다.', 'error');
    return;
  }

  try {
    const result = await parseExcelFile(file);

    if (result.policies.length === 0) {
      showToast('파일에서 보험 데이터를 찾을 수 없습니다.', 'error');
      return;
    }

    const totalCoverages = result.policies.reduce((s, p) => s + p.coverages.length, 0);

    const modal = document.getElementById('upload-modal');
    const body = document.getElementById('modal-body');
    const groupName = currentGroup ? currentGroup.name : '';
    body.innerHTML = `
      <p style="margin-bottom: 12px;"><strong>${result.name}</strong>님의 보험 데이터를 가져왔습니다.</p>
      <div style="background: rgba(255,255,255,0.03); border-radius: 8px; padding: 12px;">
        <p>📁 그룹: <strong>${groupName}</strong></p>
        <p>📋 보험 <strong>${result.policies.length}건</strong></p>
        <p>🛡️ 보장항목 <strong>${totalCoverages}건</strong></p>
        <ul style="margin-top: 8px; padding-left: 20px; color: var(--text-muted); font-size: 0.82rem;">
          ${result.policies.map(p => `<li>${p.insurer} - ${p.policyName} (${p.coverages.length}건)</li>`).join('')}
        </ul>
      </div>
    `;
    modal.style.display = 'flex';

    return new Promise(resolve => {
      const confirm = document.getElementById('modal-confirm');
      const close = document.getElementById('modal-close');
      const backdrop = modal.querySelector('.modal-backdrop');

      const cleanup = () => {
        modal.style.display = 'none';
        confirm.removeEventListener('click', onConfirm);
        close.removeEventListener('click', onClose);
        backdrop.removeEventListener('click', onClose);
      };

      const onConfirm = () => {
        store.addMemberData(result.name, result.policies);
        showToast(`${result.name}님의 보험 데이터가 추가되었습니다!`, 'success');
        cleanup();
        resolve();
      };

      const onClose = () => {
        cleanup();
        resolve();
      };

      confirm.addEventListener('click', onConfirm);
      close.addEventListener('click', onClose);
      backdrop.addEventListener('click', onClose);
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ── Render All ──
function renderAll() {
  renderGroupList();
  renderMemberList();
  renderTopBar();
  if (isHospitalMode) {
    document.getElementById('dashboard-content').style.display = 'none';
    document.getElementById('hospital-content').style.display = 'block';
    renderHospitalMode();
  } else {
    document.getElementById('dashboard-content').style.display = 'flex';
    document.getElementById('hospital-content').style.display = 'none';
    renderDashboard();
  }
}

// ── Init ──
function init() {
  store.subscribe(renderAll);
  renderAll();

  // Upload
  const uploadArea = document.getElementById('upload-area');
  const fileInput = document.getElementById('file-input');
  uploadArea.addEventListener('click', () => fileInput.click());
  uploadArea.addEventListener('dragover', (e) => { e.preventDefault(); uploadArea.classList.add('drag-over'); });
  uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('drag-over'));
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    handleFileUpload(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', (e) => {
    handleFileUpload(e.target.files[0]);
    fileInput.value = '';
  });

  // Hospital mode
  const hospitalBtn = document.getElementById('hospital-mode-btn');
  hospitalBtn.addEventListener('click', () => {
    isHospitalMode = !isHospitalMode;
    hospitalBtn.classList.toggle('active', isHospitalMode);
    renderAll();
  });

  // Reset
  document.getElementById('reset-btn').addEventListener('click', () => {
    if (confirm('모든 데이터를 초기 상태로 복원하시겠습니까?\n(모든 가정 그룹과 비밀번호가 초기화됩니다)')) {
      store.resetData();
      expandedPolicies.clear();
      showToast('데이터가 초기화되었습니다.', 'info');
    }
  });

  // Search
  const searchInput = document.getElementById('search-input');
  let searchTimeout;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      searchQuery = searchInput.value;
      if (!isHospitalMode) renderDashboard();
    }, 300);
  });

  // Add Group Button
  document.getElementById('add-group-btn').addEventListener('click', () => {
    showGroupModal(null);
  });

  // Mobile sidebar
  const sidebarToggle = document.getElementById('sidebar-toggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.createElement('div');
  overlay.className = 'sidebar-overlay';
  document.body.appendChild(overlay);
  sidebarToggle.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('visible', sidebar.classList.contains('open'));
  });
  overlay.addEventListener('click', () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('visible');
  });
}

document.addEventListener('DOMContentLoaded', init);
