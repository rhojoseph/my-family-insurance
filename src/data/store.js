// 데이터 상태 관리 - 가정 그룹 + 비밀번호 보호 (Firebase 연동)
import { sampleData } from './sampleData.js';
import { db, collection, doc, setDoc, deleteDoc, onSnapshot } from './firebase.js';

const STORAGE_KEY = 'insurance_dashboard_data';
const GROUPS_KEY = 'insurance_dashboard_groups';

// ── 간단한 비밀번호 해싱 (SHA-256) ──
async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password + '_insurance_salt_2024');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(password, hash) {
  const computed = await hashPassword(password);
  return computed === hash;
}

class Store {
  constructor() {
    this.data = {};         // { memberName: { name, policies } }
    this.groups = {};       // { groupId: { id, name, emoji, passwordHash, members: [name], unlocked: false } }
    this.currentMember = null;
    this.currentGroup = null;
    this.listeners = [];
    
    this.isGroupsLoaded = false;
    this.isMembersLoaded = false;
    this.unsubscribeGroups = null;
    this.unsubscribeData = null;
    
    this.setupListeners();
  }

  // Firestore 실시간 리스너 설정
  setupListeners() {
    // Groups 컬렉션 리스너
    this.unsubscribeGroups = onSnapshot(collection(db, "groups"), (snapshot) => {
      const newGroups = {};
      snapshot.forEach(docSnap => {
        const g = docSnap.data();
        // 메모리에 있던 잠금해제 상태 유지 (새로고침 전까지)
        const wasUnlocked = this.groups[g.id] ? this.groups[g.id].unlocked : (g.passwordHash === null);
        
        newGroups[g.id] = {
          ...g,
          unlocked: wasUnlocked 
        };
      });
      
      this.groups = newGroups;
      this.isGroupsLoaded = true;
      this.checkReadyAndFocus();
    }, error => {
      console.error("Groups 실시간 업데이트 오류:", error);
    });

    // Data(Members) 컬렉션 리스너
    this.unsubscribeData = onSnapshot(collection(db, "members"), (snapshot) => {
      const newData = {};
      snapshot.forEach(docSnap => {
        newData[docSnap.id] = docSnap.data();
      });
      
      this.data = newData;
      this.isMembersLoaded = true;
      this.checkReadyAndFocus();
    }, error => {
      console.error("Members 실시간 업데이트 오류:", error);
    });
  }

  async checkReadyAndFocus() {
    if (!this.isGroupsLoaded || !this.isMembersLoaded) return;

    // 데이터가 아예 없다면 샘플 데이터 주입 (최초 1회)
    if (Object.keys(this.data).length === 0 && Object.keys(this.groups).length === 0) {
      await this.injectSampleData();
      return; // 리스너가 다시 돌면서 checkReadyAndFocus 호출됨
    }

    // 포커스 자동 맞춤
    if (!this.currentGroup || !this.groups[this.currentGroup]) {
      const firstUnlocked = Object.values(this.groups).find(g => g.unlocked);
      if (firstUnlocked) {
        this.currentGroup = firstUnlocked.id;
        if (firstUnlocked.members && firstUnlocked.members.length > 0) {
          this.currentMember = firstUnlocked.members[0];
        } else {
          this.currentMember = null;
        }
      } else if (Object.keys(this.groups).length > 0) {
        this.currentGroup = Object.keys(this.groups)[0];
        this.currentMember = null;
      }
    } else {
      const cg = this.groups[this.currentGroup];
      if (this.currentMember && !this.data[this.currentMember]) {
        this.currentMember = (cg.members && cg.members.length > 0) ? cg.members[0] : null;
      }
    }

    // 구버전 localStorage 정리
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(GROUPS_KEY);

    this.notify();
  }

  async injectSampleData() {
    console.log("샘플 데이터 주입 시작...");
    // 멤버 데이터 넣기
    for (const [name, memberData] of Object.entries(sampleData)) {
      await setDoc(doc(db, "members", name), memberData);
    }
    
    // 기본 그룹 만들기
    const defaultGroup = {
      id: 'default',
      name: '우리 가정',
      emoji: '🏠',
      passwordHash: null,
      members: Object.keys(sampleData)
    };
    await setDoc(doc(db, "groups", "default"), defaultGroup);
  }

  // ── 그룹 관리 ──
  getGroups() {
    return Object.values(this.groups);
  }

  getGroup(groupId) {
    return this.groups[groupId] || null;
  }

  getCurrentGroup() {
    return this.groups[this.currentGroup] || null;
  }

  async createGroup(name, emoji, password) {
    const id = 'group_' + Date.now();
    const passwordHash = password ? await hashPassword(password) : null;
    const newGroup = {
      id,
      name,
      emoji: emoji || '🏠',
      passwordHash,
      members: []
    };
    
    // 로컬 상태 즉시 업데이트 (비밀번호 없는 경우 잠금해제 시작용)
    newGroup.unlocked = passwordHash === null;
    this.groups[id] = newGroup; 
    this.currentGroup = id;

    await setDoc(doc(db, "groups", id), {
      id: newGroup.id,
      name: newGroup.name,
      emoji: newGroup.emoji,
      passwordHash: newGroup.passwordHash,
      members: newGroup.members
    });
    return id;
  }

  async updateGroup(groupId, name, emoji, newPassword) {
    const group = this.groups[groupId];
    if (!group) return;
    
    const updateData = {
      name,
      emoji: emoji || group.emoji
    };

    if (newPassword !== undefined) {
      updateData.passwordHash = newPassword ? await hashPassword(newPassword) : null;
    }

    await setDoc(doc(db, "groups", groupId), updateData, { merge: true });
    
    // 비밀번호 해제 시 로컬 잠금 상태 업데이트
    if (newPassword !== undefined && !newPassword) {
        if(this.groups[groupId]) this.groups[groupId].unlocked = true;
        this.notify();
    }
  }

  async deleteGroup(groupId) {
    if (groupId === 'default' && Object.keys(this.groups).length <= 1) return; // 최소 1개 그룹 유지
    const group = this.groups[groupId];
    if (!group) return;

    // 그룹 내 멤버의 데이터도 DB에서 삭제
    if (group.members) {
      for (const m of group.members) {
        await deleteDoc(doc(db, "members", m));
      }
    }
    
    // 그룹 삭제
    await deleteDoc(doc(db, "groups", groupId));
  }

  async unlockGroup(groupId, password) {
    const group = this.groups[groupId];
    if (!group) return false;
    if (!group.passwordHash) {
      group.unlocked = true;
      return true;
    }
    const ok = await verifyPassword(password, group.passwordHash);
    if (ok) {
      group.unlocked = true;
      this.currentGroup = groupId;
      if (group.members && group.members.length > 0) {
        this.currentMember = group.members[0];
      }
      this.notify();
    }
    return ok;
  }

  lockGroup(groupId) {
    const group = this.groups[groupId];
    if (!group || !group.passwordHash) return;
    group.unlocked = false;
    if (this.currentGroup === groupId) {
      // 잠긴 그룹이면 다른 열린 그룹으로 전환
      const unlocked = Object.values(this.groups).find(g => g.unlocked);
      if (unlocked) {
        this.currentGroup = unlocked.id;
        this.currentMember = unlocked.members && unlocked.members.length > 0 ? unlocked.members[0] : null;
      } else {
        this.currentMember = null;
      }
    }
    this.notify();
  }

  setCurrentGroup(groupId) {
    const group = this.groups[groupId];
    if (!group) return;
    this.currentGroup = groupId;
    if (group.members && group.members.length > 0) {
      this.currentMember = group.members[0];
    } else {
      this.currentMember = null;
    }
    this.notify();
  }

  // ── 멤버 관리 ──
  getMembers() {
    const group = this.getCurrentGroup();
    if (!group || !group.unlocked || !group.members) return [];
    return group.members.filter(m => this.data[m]);
  }

  getMemberData(name) {
    return this.data[name] || null;
  }

  getCurrentMemberData() {
    return this.data[this.currentMember] || null;
  }

  setCurrentMember(name) {
    this.currentMember = name;
    this.notify();
  }

  async addMemberData(name, policies, groupId) {
    const targetGroup = groupId || this.currentGroup;
    let memberData = this.data[name];
    
    if (memberData) {
      memberData.policies = [...memberData.policies, ...policies];
    } else {
      memberData = { name, policies };
    }

    // Firestore에 멤버 저장
    await setDoc(doc(db, "members", name), memberData);

    // 그룹에 멤버 이름 추가 (아직 없으면)
    const group = this.groups[targetGroup];
    if (group) {
      const currentMembers = group.members || [];
      if (!currentMembers.includes(name)) {
        const newMembers = [...currentMembers, name];
        await setDoc(doc(db, "groups", targetGroup), { members: newMembers }, { merge: true });
      }
    }

    this.currentMember = name;
  }

  async removeMember(name) {
    // Firestore에서 멤버 삭제
    await deleteDoc(doc(db, "members", name));

    // 모든 그룹에서 멤버 제거
    for (const [gid, g] of Object.entries(this.groups)) {
      if (g.members && g.members.includes(name)) {
        const newMembers = g.members.filter(m => m !== name);
        await setDoc(doc(db, "groups", gid), { members: newMembers }, { merge: true });
      }
    }
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(l => l());
  }

  // 통계 계산
  getStats(memberName) {
    const member = this.data[memberName || this.currentMember];
    if (!member) return null;

    const policies = member.policies;
    const totalCoverages = policies.reduce((sum, p) => sum + p.coverages.length, 0);
    const totalAmount = policies.reduce((sum, p) => sum + p.coverages.reduce((s, c) => s + c.amount, 0), 0);
    const maxCoverage = policies.reduce((max, p) => {
      const pMax = p.coverages.reduce((m, c) => Math.max(m, c.amount), 0);
      return Math.max(max, pMax);
    }, 0);

    const categories = {};
    policies.forEach(p => {
      p.coverages.forEach(c => {
        const cat = this.getCategoryGroup(c.category);
        if (!categories[cat]) {
          categories[cat] = { count: 0, totalAmount: 0, items: [] };
        }
        categories[cat].count++;
        categories[cat].totalAmount += c.amount;
        categories[cat].items.push({ ...c, insurer: p.insurer, policyName: p.policyName });
      });
    });

    return { policyCount: policies.length, totalCoverages, totalAmount, maxCoverage, categories };
  }

  getCategoryGroup(category) {
    if (category.includes('사망')) return '사망보장';
    if (category.includes('후유장해')) return '후유장해';
    if (category.includes('암') && (category.includes('진단') || category === '암진단' || category === '소액암진단')) return '암 진단';
    if (category.includes('암') && (category.includes('수술') || category.includes('입원') || category.includes('통원') || category.includes('치료'))) return '암 치료';
    if (category.includes('뇌') || category.includes('뇌졸중') || category.includes('뇌혈관')) return '뇌질환';
    if (category.includes('심') || category.includes('심근') || category.includes('심장') || category.includes('허혈')) return '심장질환';
    if (category.includes('진단') || category.includes('골절') || category.includes('화상')) return '진단비';
    if (category.includes('수술')) return '수술비';
    if (category.includes('입원')) return '입원비';
    if (category.includes('통원')) return '통원비';
    if (category.includes('항암') || category.includes('방사선')) return '암 치료';
    if (category.includes('자동차') || category.includes('운전')) return '자동차보험';
    return '기타보장';
  }

  async resetData() {
    // 모든 그룹과 멤버 삭제
    for (const m of Object.keys(this.data)) {
      await deleteDoc(doc(db, "members", m));
    }
    for (const g of Object.keys(this.groups)) {
      await deleteDoc(doc(db, "groups", g));
    }
    
    // 다시 샘플 데이터 주입
    this.data = {};
    this.groups = {};
    await this.injectSampleData();
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(GROUPS_KEY);
  }
}

export const store = new Store();
export { hashPassword, verifyPassword };
