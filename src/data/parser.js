// 엑셀 파일 파싱
import * as XLSX from 'xlsx';

export function parseExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const result = parseWorkbook(workbook, file.name);
        resolve(result);
      } catch (err) {
        reject(new Error('엑셀 파일 파싱 실패: ' + err.message));
      }
    };
    reader.onerror = () => reject(new Error('파일 읽기 실패'));
    reader.readAsArrayBuffer(file);
  });
}

function parseWorkbook(workbook, filename) {
  // 파일명에서 이름 추출 (확장자 제거)
  const memberName = filename.replace(/\.(xlsx|xls)$/i, '');
  const policies = [];

  workbook.SheetNames.forEach(sheetName => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
    
    if (rows.length < 5) return; // 최소 헤더 + 1 데이터 행

    // Row 1: 보험사
    const insurer = rows[0] && rows[0][1] ? String(rows[0][1]).trim() : '';
    // Row 2: 보험명
    const policyName = rows[1] && rows[1][1] ? String(rows[1][1]).trim() : '';
    
    if (!insurer || !policyName) return;

    // Row 4: 헤더 확인
    const header = rows[3];
    if (!header || !header[0] || String(header[0]).trim() !== '순번') return;

    const coverages = [];
    for (let i = 4; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row[0] == null) continue;

      const coverage = {
        id: Number(row[0]) || (i - 3),
        category: row[2] ? String(row[2]).trim() : '',
        name: row[3] ? String(row[3]).trim() : '',
        status: row[4] ? String(row[4]).trim() : '정상',
        amount: Number(row[5]) || 0
      };

      if (coverage.category && coverage.name) {
        coverages.push(coverage);
      }
    }

    if (coverages.length > 0) {
      policies.push({
        insurer,
        policyName,
        coverages
      });
    }
  });

  return {
    name: memberName,
    policies
  };
}
