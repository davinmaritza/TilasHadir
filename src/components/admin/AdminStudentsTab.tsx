import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  ScanFace,
  Trash2,
  Upload,
} from 'lucide-react';
import { getEnrolledAngleCount } from '../../lib/faceRecognition';
import {
  createStudent,
  deleteStudentById,
  importStudentsBatch,
  seedSampleRplStudents,
  updateStudentProfile,
} from '../../lib/dataService';
import type { Student } from '../../types/attendance';

export interface AdminFeedback {
  type: 'ok' | 'err';
  text: string;
}

interface AdminStudentsTabProps {
  ownerId: string;
  students: Student[];
  authorizedTeachers: string[];
  onOpenEnroll: (student: Student) => void;
  onFeedback: (feedback: AdminFeedback | null) => void;
}

const CLASS_PRESETS = [
  'X PPLG 1',
  'X PPLG 2',
  'XI RPL 1',
  'XI RPL 2',
  'XII RPL 1',
  'XII RPL 2',
];

interface ParsedImportRow {
  rowNumber: number;
  nis: string;
  name: string;
  status: 'valid' | 'duplicate_db' | 'duplicate_file' | 'invalid';
  reason?: string;
}

function defaultMajorForClass(className: string): string {
  return className.toUpperCase().includes('PPLG')
    ? 'Pengembangan Perangkat Lunak dan Gim'
    : 'Rekayasa Perangkat Lunak';
}

function parseImportRows(
  rawText: string,
  existingStudents: Student[]
): ParsedImportRow[] {
  const existingNisSet = new Set(
    existingStudents.map((s) => s.nis.trim().toUpperCase())
  );
  const seenBatchNis = new Set<string>();
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const rows: ParsedImportRow[] = [];
  let rowIndex = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    let delimiter = ',';
    if (trimmed.includes('\t')) delimiter = '\t';
    else if (trimmed.includes(';')) delimiter = ';';

    const parts = trimmed
      .split(delimiter)
      .map((cell) => cell.replace(/^"(.*)"$/, '$1').trim());

    if (rowIndex === 0) {
      const firstLower = (parts[0] || '').toLowerCase();
      const secondLower = (parts[1] || '').toLowerCase();
      if (
        firstLower === 'nis' ||
        firstLower === 'no' ||
        firstLower === 'nomor' ||
        secondLower === 'nis' ||
        secondLower.includes('nama')
      ) {
        rowIndex += 1;
        continue;
      }
    }
    rowIndex += 1;

    let rawNis = parts[0] || '';
    let rawName = parts[1] || '';

    // Support 3-column sheet exports: No, NIS, Nama Lengkap
    if (
      parts.length >= 3 &&
      /^\d{1,3}$/.test(rawNis) &&
      parts[1] &&
      parts[2]
    ) {
      rawNis = parts[1];
      rawName = parts[2];
    }

    const cleanNis = rawNis.replace(/[^0-9A-Za-z-]/g, '').slice(0, 20);
    const cleanName = rawName.replace(/\s+/g, ' ').trim().slice(0, 80);
    const nisKey = cleanNis.toUpperCase();

    if (cleanNis.length < 4 || !/^[0-9A-Za-z-]+$/.test(cleanNis)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis || rawNis || '—',
        name: cleanName || rawName || '—',
        status: 'invalid',
        reason: 'NIS minimal 4 karakter (huruf/angka/tanda hubung)',
      });
      continue;
    }

    if (cleanName.length < 2) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName || '—',
        status: 'invalid',
        reason: 'Nama siswa minimal 2 karakter',
      });
      continue;
    }

    if (existingNisSet.has(nisKey)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName,
        status: 'duplicate_db',
        reason: 'NIS sudah terdaftar di sistem',
      });
      continue;
    }

    if (seenBatchNis.has(nisKey)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName,
        status: 'duplicate_file',
        reason: 'NIS ganda di daftar impor',
      });
      continue;
    }

    seenBatchNis.add(nisKey);
    rows.push({
      rowNumber: rowIndex,
      nis: cleanNis,
      name: cleanName,
      status: 'valid',
    });
  }

  return rows;
}

/** Tab manajemen data siswa, import CSV per kelas, dan pemicu pendaftaran wajah 3 sudut. */
export function AdminStudentsTab({
  ownerId,
  students,
  authorizedTeachers,
  onOpenEnroll,
  onFeedback,
}: AdminStudentsTabProps) {
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formNis, setFormNis] = useState('');
  const [formName, setFormName] = useState('');
  const [formClass, setFormClass] = useState('XI RPL 1');
  const [formMajor, setFormMajor] = useState('Rekayasa Perangkat Lunak');
  const [formActive, setFormActive] = useState(true);
  const [savingStudent, setSavingStudent] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [studentClassFilter, setStudentClassFilter] = useState('Semua');

  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importClassPreset, setImportClassPreset] = useState('XI RPL 1');
  const [importCustomClass, setImportCustomClass] = useState('');
  const [importMajor, setImportMajor] = useState('Rekayasa Perangkat Lunak');
  const [importRawText, setImportRawText] = useState('');
  const [importingClass, setImportingClass] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const studentClassOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => set.add(s.className));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [students]);

  const displayedStudents = useMemo(
    () =>
      studentClassFilter === 'Semua'
        ? students
        : students.filter((s) => s.className === studentClassFilter),
    [students, studentClassFilter]
  );

  const resolvedImportClass =
    importClassPreset === '__custom__'
      ? importCustomClass.trim().slice(0, 30)
      : importClassPreset;

  const parsedImportRows = useMemo(
    () => parseImportRows(importRawText, students),
    [importRawText, students]
  );

  const validImportRows = useMemo(
    () => parsedImportRows.filter((r) => r.status === 'valid'),
    [parsedImportRows]
  );

  function openAddStudent() {
    setEditingStudent(null);
    setFormNis('');
    setFormName('');
    setFormClass('XI RPL 1');
    setFormMajor('Rekayasa Perangkat Lunak');
    setFormActive(true);
    setShowImportPanel(false);
    setShowStudentForm(true);
  }

  function openEditStudent(s: Student) {
    setEditingStudent(s);
    setFormNis(s.nis);
    setFormName(s.name);
    setFormClass(s.className);
    setFormMajor(s.major);
    setFormActive(s.active);
    setShowImportPanel(false);
    setShowStudentForm(true);
  }

  function toggleImportPanel() {
    setShowStudentForm(false);
    setEditingStudent(null);
    setShowImportPanel((prev) => !prev);
  }

  function handleSelectImportClass(nextClass: string) {
    setImportClassPreset(nextClass);
    if (nextClass !== '__custom__') {
      setImportMajor(defaultMajorForClass(nextClass));
    }
  }

  function handleDownloadCsvTemplate() {
    const targetCls = resolvedImportClass || 'XI RPL 1';
    const content = [
      'NIS,Nama Lengkap',
      '25261001,Ahmad Fauzan Pratama',
      '25261002,Siti Nurhaliza Putri',
      '25261003,Raka Aditya Ramadhan',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `template-import-siswa-${targetCls.toLowerCase().replace(/\s+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleImportFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportRawText(text);
      onFeedback(null);
    } catch {
      onFeedback({ type: 'err', text: 'Gagal membaca file CSV/TXT yang dipilih.' });
    } finally {
      if (importFileRef.current) importFileRef.current.value = '';
    }
  }

  async function handleExecuteImport(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);

    if (resolvedImportClass.length < 2) {
      onFeedback({ type: 'err', text: 'Nama kelas tujuan minimal 2 karakter.' });
      return;
    }
    if (importMajor.trim().length < 2) {
      onFeedback({ type: 'err', text: 'Nama kompetensi keahlian minimal 2 karakter.' });
      return;
    }
    if (validImportRows.length === 0) {
      onFeedback({
        type: 'err',
        text: 'Tidak ada baris siswa yang valid dan siap diimpor.',
      });
      return;
    }

    setImportingClass(true);
    try {
      const count = await importStudentsBatch(
        ownerId,
        validImportRows.map((row) => ({
          nis: row.nis,
          name: row.name,
          className: resolvedImportClass,
          major: importMajor.trim(),
        })),
        authorizedTeachers
      );
      const skipped = parsedImportRows.length - count;
      onFeedback({
        type: 'ok',
        text: `Berhasil mengimpor ${count} siswa ke kelas ${resolvedImportClass}${
          skipped > 0 ? ` (${skipped} baris duplikat/tidak valid dilewati)` : ''
        }.`,
      });
      setImportRawText('');
      setStudentClassFilter(resolvedImportClass);
      setShowImportPanel(false);
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengimpor daftar siswa.',
      });
    } finally {
      setImportingClass(false);
    }
  }

  async function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    if (formNis.trim().length < 4 || formName.trim().length < 2) {
      onFeedback({ type: 'err', text: 'NIS minimal 4 karakter dan nama minimal 2 karakter.' });
      return;
    }

    setSavingStudent(true);
    try {
      if (editingStudent) {
        await updateStudentProfile(editingStudent.id, {
          nis: formNis,
          name: formName,
          className: formClass,
          major: formMajor,
          active: formActive,
        });
        onFeedback({ type: 'ok', text: `Data siswa ${formName} berhasil diperbarui.` });
      } else {
        await createStudent(ownerId, {
          nis: formNis,
          name: formName,
          className: formClass,
          major: formMajor,
          active: formActive,
          authorizedTeacherEmails: authorizedTeachers,
        });
        onFeedback({
          type: 'ok',
          text: `Siswa ${formName} ditambahkan. Silakan klik "Daftarkan Wajah" untuk merekam biometrik wajah.`,
        });
      }
      setShowStudentForm(false);
      setEditingStudent(null);
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data siswa.',
      });
    } finally {
      setSavingStudent(false);
    }
  }

  async function handleDeleteStudent(s: Student) {
    onFeedback(null);
    try {
      await deleteStudentById(s.id);
      onFeedback({ type: 'ok', text: `Siswa ${s.name} dihapus dari daftar.` });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus siswa.',
      });
    }
  }

  async function handleSeedSample() {
    setSeeding(true);
    onFeedback(null);
    try {
      const count = await seedSampleRplStudents(ownerId, authorizedTeachers);
      onFeedback({
        type: 'ok',
        text: `${count} data contoh siswa Jurusan RPL SMKN 13 Bandung berhasil ditambahkan.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan data contoh.',
      });
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm text-slate-600">
            Total <strong className="font-mono tabular-nums text-[#242426]">{students.length}</strong> siswa ·{' '}
            <strong className="font-mono tabular-nums text-[#242426]">
              {students.filter((s) => s.faceDescriptor.length === 128).length}
            </strong>{' '}
            wajah terdaftar
          </div>

          {students.length > 0 && (
            <select
              value={studentClassFilter}
              onChange={(e) => setStudentClassFilter(e.target.value)}
              aria-label="Filter siswa berdasarkan kelas"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-[#242426] focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            >
              {studentClassOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls === 'Semua' ? 'Semua Kelas' : cls}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {students.length === 0 && (
            <button
              type="button"
              onClick={handleSeedSample}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
              Isi Data Contoh RPL
            </button>
          )}
          <button
            type="button"
            onClick={toggleImportPanel}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border rounded-xl transition-colors whitespace-nowrap shrink-0 ${
              showImportPanel
                ? 'bg-[#242426] text-white border-[#242426]'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import Siswa per Kelas
          </button>
          <button
            type="button"
            onClick={openAddStudent}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa Baru
          </button>
        </div>
      </div>

      {/* IMPORT SISWA PER KELAS PANEL */}
      {showImportPanel && (
        <form
          onSubmit={handleExecuteImport}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#242426]">
                Import Siswa Massal per Kelas
              </h2>
              <p className="text-xs text-slate-500">
                Unggah file CSV atau salin-tempel daftar NIS dan Nama langsung dari Excel / Google Sheets untuk dimasukkan ke satu kelas sekaligus.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template CSV
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2362E4] bg-[#2362E4]/10 hover:bg-[#2362E4]/15 border border-[#A1D1F8] rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                Pilih File CSV / TXT
                <input
                  ref={importFileRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Kelas Tujuan
              </label>
              <select
                value={importClassPreset}
                onChange={(e) => handleSelectImportClass(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              >
                {CLASS_PRESETS.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
                <option value="__custom__">Kelas Lainnya (Ketik Manual)</option>
              </select>
            </div>

            {importClassPreset === '__custom__' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Nama Kelas Baru
                </label>
                <input
                  type="text"
                  required
                  value={importCustomClass}
                  onChange={(e) => setImportCustomClass(e.target.value)}
                  placeholder="Contoh: XI RPL 3"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
                />
              </div>
            )}

            <div
              className={`space-y-1.5 ${
                importClassPreset === '__custom__' ? '' : 'lg:col-span-2'
              }`}
            >
              <label className="block text-xs font-medium text-slate-700">
                Kompetensi Keahlian / Jurusan
              </label>
              <input
                type="text"
                required
                value={importMajor}
                onChange={(e) => setImportMajor(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Daftar Siswa (Format per baris: <span className="font-mono">NIS, Nama Lengkap</span> atau tempel 2–3 kolom dari Excel)
            </label>
            <textarea
              rows={6}
              value={importRawText}
              onChange={(e) => setImportRawText(e.target.value)}
              placeholder={'25261001, Ahmad Fauzan Pratama\n25261002, Siti Nurhaliza Putri\n25261003\tRaka Aditya Ramadhan'}
              className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          {parsedImportRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F9F9FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#242426]">
                  Pratinjau Impor Kelas {resolvedImportClass || '—'}
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span className="text-emerald-700 font-medium">
                    Siap: {validImportRows.length}
                  </span>
                  <span className="text-slate-500">
                    Dilewati: {parsedImportRows.length - validImportRows.length}
                  </span>
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F9F9FA] text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">NIS</th>
                      <th className="py-2 px-3">Nama Lengkap</th>
                      <th className="py-2 px-3">Kelas</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedImportRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.nis}`}>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                          {row.nis}
                        </td>
                        <td className="py-2 px-3 font-medium text-[#242426]">
                          {row.name}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {resolvedImportClass || '—'}
                        </td>
                        <td className="py-2 px-3">
                          {row.status === 'valid' ? (
                            <span className="text-emerald-700 font-medium">
                              Siap Diimpor
                            </span>
                          ) : (
                            <span className="text-amber-700">
                              {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowImportPanel(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-xl"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={importingClass || validImportRows.length === 0 || resolvedImportClass.length < 2}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
            >
              {importingClass ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Import {validImportRows.length} Siswa ke {resolvedImportClass || 'Kelas'}
            </button>
          </div>
        </form>
      )}

      {showStudentForm && (
        <form
          onSubmit={handleSaveStudent}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#242426]">
            {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa SMKN 13 Bandung'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                NIS
              </label>
              <input
                type="text"
                required
                value={formNis}
                onChange={(e) => setFormNis(e.target.value)}
                placeholder="Contoh: 24251009"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Nama siswa"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Kelas
              </label>
              <input
                type="text"
                required
                list="class-preset-list"
                value={formClass}
                onChange={(e) => setFormClass(e.target.value)}
                placeholder="Contoh: XI RPL 1"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
              <datalist id="class-preset-list">
                {CLASS_PRESETS.map((cls) => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Kompetensi Keahlian
              </label>
              <input
                type="text"
                required
                value={formMajor}
                onChange={(e) => setFormMajor(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="rounded border-slate-300 text-[#2362E4] focus:ring-[#2362E4]"
              />
              Siswa Aktif
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowStudentForm(false);
                  setEditingStudent(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingStudent}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors"
              >
                {savingStudent ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                {editingStudent ? 'Simpan Perubahan' : 'Simpan Siswa'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {displayedStudents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              {students.length === 0
                ? 'Daftar siswa masih kosong'
                : `Tidak ada siswa pada filter kelas ${studentClassFilter}`}
            </p>
            <p className="text-xs text-slate-500">
              Klik "Import Siswa per Kelas", "Tambah Siswa Baru", atau "Isi Data Contoh RPL" untuk mulai mengelola absensi wajah.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F9F9FA] text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Foto</th>
                  <th className="py-3 px-4">NIS</th>
                  <th className="py-3 px-4">Nama Siswa</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Data Wajah</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedStudents.map((s) => {
                  const angleCount = getEnrolledAngleCount(s);
                  const hasFace = angleCount > 0;
                  return (
                    <tr key={s.id} className="hover:bg-[#F9F9FA] transition-colors">
                      <td className="py-2.5 px-4">
                        {s.photoDataUrl ? (
                          <img
                            src={s.photoDataUrl}
                            alt={s.name}
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-600">
                            {s.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {s.nis}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#242426]">
                        {s.name}
                        {!s.active && (
                          <span className="ml-2 text-xs text-slate-400">(Nonaktif)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {s.className}
                      </td>
                      <td className="py-2.5 px-4">
                        {hasFace ? (
                          <span
                            className={`text-xs font-medium tabular-nums ${
                              angleCount === 3 ? 'text-emerald-700' : 'text-[#2362E4]'
                            }`}
                          >
                            Terdaftar ({angleCount}/3 sudut)
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-700">
                            Belum direkam
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenEnroll(s)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2362E4] bg-[#2362E4]/10 hover:bg-[#2362E4]/15 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <ScanFace className="w-3.5 h-3.5" />
                            {hasFace ? 'Perbarui Wajah' : 'Daftarkan Wajah'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStudent(s)}
                            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg transition-colors"
                            aria-label={`Edit ${s.name}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStudent(s)}
                            className="p-2 text-slate-500 hover:text-red-600 rounded-lg transition-colors"
                            aria-label={`Hapus ${s.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
