import React, { useEffect, useRef, useState } from 'react';
import { FileText, ArrowRight } from 'lucide-react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import type {
  AIProposalContent,
  BrandingSettings,
  ProposalFormData,
  ProposalStatus,
  SavedProposalDraft,
  TrainerProfile,
} from './types/proposal';
import { getSampleFormData, uiLabels } from './lib/i18n';
import {
  calculateEndDateIso,
  getDefaultBrandingSettings,
  getDefaultTrainerProfile,
  getTodayIsoDate,
} from './lib/proposalUtils';
import { exportProposalToDocx } from './lib/docxExport';
import {
  deleteDraftFromFirestore,
  fetchDraftsFromFirestore,
  fetchSettingsFromFirestore,
  getFirebaseAnalytics,
  syncDraftToFirestore,
  syncSettingsToFirestore,
  trackFirebaseEvent,
  updateDraftStatusInFirestore,
} from './lib/firebase';
import { Navbar, type WorkspaceTab } from './components/Navbar';
import { ProposalForm } from './components/ProposalForm';
import {
  A4DocumentPreview,
  type RefineActionKey,
  type RefineSectionKey,
} from './components/A4DocumentPreview';
import { BrandingTrainerView } from './components/BrandingTrainerView';
import { DraftsView } from './components/DraftsView';
import { FormatGuideView } from './components/FormatGuideView';

const DRAFTS_STORAGE_KEY = 'impak_niaga_proposal_drafts_v1';
const BRANDING_STORAGE_KEY = 'impak_niaga_branding_v1';
const TRAINER_STORAGE_KEY = 'impak_niaga_trainer_v1';

const A4_PDF_SAFE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; background-color: #ffffff; color: #111827; font-family: Arial, Helvetica, sans-serif; }
  .no-print { display: none !important; }
  .a4-page { width: 210mm; min-height: 297mm; padding: 16mm 18mm; margin: 0; background-color: #ffffff; color: #111827; border: none; box-shadow: none; font-family: Arial, Helvetica, sans-serif; display: flex; flex-direction: column; justify-content: space-between; position: relative; }
  .a4-page-body { flex: 1 1 auto; }
  .a4-page h1 { font-family: Arial, Helvetica, sans-serif; font-size: 18pt; font-weight: 700; text-transform: uppercase; margin: 0 0 4px 0; color: #002147; line-height: 1.2; text-align: center; letter-spacing: 0.02em; }
  .a4-page h2.doc-subtitle { font-family: Arial, Helvetica, sans-serif; font-size: 12.5pt; font-weight: 700; text-transform: uppercase; margin: 4px 0 3px 0; color: #111827; text-align: center; }
  .a4-page h2.section-heading { font-family: Arial, Helvetica, sans-serif; font-size: 11.5pt; font-weight: 700; line-height: 1.35; text-transform: uppercase; margin-top: 12px; margin-bottom: 7px; border-bottom: 1.5px solid #002147; padding-bottom: 5px; color: #002147; letter-spacing: 0.015em; }
  .a4-page h3.sub-heading { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; font-weight: 700; line-height: 1.35; margin-top: 9px; margin-bottom: 5px; color: #002147; }
  .a4-page p, .a4-page li, .a4-page td { font-family: Arial, Helvetica, sans-serif; font-size: 9.6pt; line-height: 1.48; color: #1f2937; }
  .a4-page p.prose-paragraph { text-align: justify; margin-bottom: 7px; }
  .a4-page ol { list-style-type: decimal; padding-left: 18px; margin-top: 4px; margin-bottom: 8px; }
  .a4-page ol li { margin-bottom: 3.5px; padding-left: 3px; }
  .a4-page table { width: 100%; border-collapse: collapse; margin-top: 5px; margin-bottom: 9px; }
  .a4-page th, .a4-page td { font-family: Arial, Helvetica, sans-serif; border: 1px solid #cbd5e1; padding: 5.5px 8px; font-size: 8.9pt; line-height: 1.4; vertical-align: top; }
  .a4-page th { background-color: #002147; color: #ffffff; font-weight: 700; text-align: center; border-color: #002147; }
  .a4-page .num-cell { font-family: Arial, Helvetica, sans-serif; font-variant-numeric: tabular-nums; }
`;

function createDefaultFormData(branding?: BrandingSettings): ProposalFormData {
  const today = getTodayIsoDate();
  const end = calculateEndDateIso(today, 2);
  const prefix = branding?.refPrefix || 'IN/PROP/2026';
  return {
    bahasa: 'melayu',
    namaProgram: '',
    namaSyarikat: '',
    namaPenerimaSurat: '',
    noRujukan: `${prefix}/001`,
    sektorOrganisasi: 'Korporat / GLC',
    tahapPeserta: 'Pengurusan Pertengahan & Eksekutif',
    huraianProgram: '',
    bilanganHari: 2,
    bilanganPeserta: 30,
    tarikhMula: today,
    tarikhAkhir: end,
    lokasiProgram: 'Hotel',
    bajetPerPeserta: 250,
    kadarPenceramahHarian: 3500,
    costMode: 'auto',
    customCostItems: [],
    diskaunPeratus: 0,
    sertakanSst: false,
    sertakanPerbandinganPakej: false,
    sertakanHrdCorp: true,
    sertakanSuratIringan: false,
    sertakanSebutHarga: false,
    sesiMalamAktif: [],
  };
}

function normalizeFormData(
  raw: Partial<ProposalFormData>,
  branding: BrandingSettings
): ProposalFormData {
  return {
    ...createDefaultFormData(branding),
    ...raw,
    customCostItems: Array.isArray(raw.customCostItems) ? raw.customCostItems : [],
    sesiMalamAktif: Array.isArray(raw.sesiMalamAktif) ? raw.sesiMalamAktif : [],
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('editor');

  const [branding, setBranding] = useState<BrandingSettings>(() => {
    try {
      const raw = localStorage.getItem(BRANDING_STORAGE_KEY);
      return raw
        ? { ...getDefaultBrandingSettings(), ...JSON.parse(raw) }
        : getDefaultBrandingSettings();
    } catch {
      return getDefaultBrandingSettings();
    }
  });

  const [trainerProfile, setTrainerProfile] = useState<TrainerProfile>(() => {
    try {
      const raw = localStorage.getItem(TRAINER_STORAGE_KEY);
      return raw
        ? { ...getDefaultTrainerProfile(), ...JSON.parse(raw) }
        : getDefaultTrainerProfile();
    } catch {
      return getDefaultTrainerProfile();
    }
  });

  const [formData, setFormData] = useState<ProposalFormData>(() => createDefaultFormData(branding));
  const [aiContent, setAiContent] = useState<AIProposalContent | null>(null);
  const [activeProposalId, setActiveProposalId] = useState<string | null>(null);
  const [activeProposalStatus, setActiveProposalStatus] = useState<ProposalStatus>('Draf');

  const [isGenerating, setIsGenerating] = useState(false);
  const [refiningSection, setRefiningSection] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [justSavedDraft, setJustSavedDraft] = useState(false);

  const [drafts, setDrafts] = useState<SavedProposalDraft[]>(() => {
    try {
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as SavedProposalDraft[];
      return parsed.map((d) => ({
        ...d,
        status: d.status || 'Draf',
      }));
    } catch {
      return [];
    }
  });

  const documentRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void getFirebaseAnalytics();

    let cancelled = false;
    (async () => {
      const [cloudDrafts, cloudSettings] = await Promise.all([
        fetchDraftsFromFirestore(),
        fetchSettingsFromFirestore(),
      ]);
      if (cancelled) return;

      if (cloudDrafts && cloudDrafts.length > 0) {
        setDrafts((prev) => {
          const merged = new Map<string, SavedProposalDraft>();
          for (const d of prev) merged.set(d.id, d);
          for (const cd of cloudDrafts) {
            const existing = merged.get(cd.id);
            const cdTime = cd.updatedAt || cd.createdAt || '';
            const existingTime = existing ? existing.updatedAt || existing.createdAt || '' : '';
            if (!existing || cdTime > existingTime) {
              merged.set(cd.id, { ...cd, status: cd.status || 'Draf' });
            }
          }
          return Array.from(merged.values())
            .sort((a, b) =>
              (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
            )
            .slice(0, 25);
        });
      }

      if (cloudSettings?.branding) {
        setBranding((prev) => ({ ...prev, ...cloudSettings.branding }));
      }
      if (cloudSettings?.trainerProfile) {
        setTrainerProfile((prev) => ({ ...prev, ...cloudSettings.trainerProfile }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding));
    } catch {
      // Ignore storage quota errors
    }
  }, [branding]);

  useEffect(() => {
    try {
      localStorage.setItem(TRAINER_STORAGE_KEY, JSON.stringify(trainerProfile));
    } catch {
      // Ignore storage quota errors
    }
  }, [trainerProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
    } catch {
      // Ignore storage quota errors
    }
  }, [drafts]);

  const UI = uiLabels[formData.bahasa];

  const handleLoadSample = () => {
    const today = formData.tarikhMula || getTodayIsoDate();
    const end = calculateEndDateIso(today, 2);
    setFormData(getSampleFormData(formData.bahasa, today, end, formData));
    setErrorMessage(null);
  };

  const handleReset = () => {
    setFormData((prev) => ({
      ...createDefaultFormData(branding),
      bahasa: prev.bahasa,
    }));
    setAiContent(null);
    setActiveProposalId(null);
    setActiveProposalStatus('Draf');
    setIsEditMode(false);
    setErrorMessage(null);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGenerating(true);
    setErrorMessage(null);
    setIsEditMode(false);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 50000);

    try {
      const response = await fetch('/api/generate-proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          bahasa: formData.bahasa,
          namaProgram: formData.namaProgram,
          namaSyarikat: formData.namaSyarikat,
          sektorOrganisasi: formData.sektorOrganisasi,
          tahapPeserta: formData.tahapPeserta,
          huraianProgram: formData.huraianProgram,
          bilanganHari: formData.bilanganHari,
          bilanganPeserta: formData.bilanganPeserta,
          lokasiProgram: formData.lokasiProgram,
          sertakanHrdCorp: formData.sertakanHrdCorp,
        }),
      });

      const rawText = await response.text();
      let payload: { proposal?: AIProposalContent; error?: string } = {};
      try {
        payload = rawText
          ? (JSON.parse(rawText) as { proposal?: AIProposalContent; error?: string })
          : {};
      } catch {
        throw new Error(
          formData.bahasa === 'english'
            ? `Server returned an unexpected response (${response.status}).`
            : `Pelayan memulangkan respons tidak sah (${response.status}).`
        );
      }

      if (!response.ok || !payload.proposal) {
        throw new Error(
          payload.error ||
            (formData.bahasa === 'english'
              ? `Unable to generate proposal (HTTP ${response.status}). Please try again.`
              : `Tidak dapat menjana kertas kerja (HTTP ${response.status}). Sila cuba lagi.`)
        );
      }

      setAiContent(payload.proposal);
      void trackFirebaseEvent('generate_proposal', {
        language: formData.bahasa,
        days: formData.bilanganHari,
        participants: formData.bilanganPeserta,
      });

      if (window.innerWidth < 1024) {
        setTimeout(() => {
          previewContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMessage(
          formData.bahasa === 'english'
            ? 'Request timed out after 50 seconds. Please check your connection or try again.'
            : 'Permintaan melebihi had masa 50 saat. Sila semak sambungan atau cuba semula.'
        );
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'Ralat sambungan ke pelayan. Sila cuba sebentar lagi.';
        setErrorMessage(msg);
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  const handleRefineSection = async (section: RefineSectionKey, action: RefineActionKey) => {
    if (!aiContent || refiningSection) return;
    setRefiningSection(section);
    setErrorMessage(null);

    try {
      const currentContent =
        section === 'hrdCorpNotes'
          ? aiContent.hrdCorpNotes ||
            (formData.bahasa === 'english'
              ? 'This training program is structured for HRD Corp SBL-Khas claimability, facilitated by certified trainers (TTT), and incorporates pre- and post-course evaluations.'
              : 'Program latihan ini dirangka memenuhi piawaian tuntutan skim HRD Corp (SBL-Khas), dikendalikan oleh jurulatih bertauliah (TTT), serta disokong dengan penilaian pra dan pasca kursus.')
          : aiContent[section];

      const response = await fetch('/api/refine-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bahasa: formData.bahasa,
          section,
          action,
          currentContent,
          context: {
            namaProgram: formData.namaProgram,
            namaSyarikat: formData.namaSyarikat,
            sektorOrganisasi: formData.sektorOrganisasi,
            tahapPeserta: formData.tahapPeserta,
          },
        }),
      });

      const payload = (await response.json()) as { refined?: unknown; error?: string };
      if (!response.ok || payload.refined === undefined) {
        throw new Error(payload.error || 'Gagal menghalus bahagian ini.');
      }

      setAiContent((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [section]: payload.refined,
        } as AIProposalContent;
      });
      void trackFirebaseEvent('refine_section', { section, action });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menghalus kandungan bahagian ini.'
      );
    } finally {
      setRefiningSection(null);
    }
  };

  const handleSaveDraft = () => {
    if (!aiContent) return;

    const existingIdx = activeProposalId
      ? drafts.findIndex((d) => d.id === activeProposalId)
      : -1;
    const docId =
      existingIdx >= 0 && activeProposalId
        ? activeProposalId
        : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const nextDraft: SavedProposalDraft = {
      id: docId,
      createdAt:
        existingIdx >= 0 ? drafts[existingIdx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: activeProposalStatus,
      formData: { ...formData },
      aiContent: { ...aiContent },
    };

    setDrafts((prev) => {
      const filtered = prev.filter((d) => d.id !== docId);
      return [nextDraft, ...filtered].slice(0, 25);
    });
    setActiveProposalId(docId);
    setJustSavedDraft(true);
    setTimeout(() => setJustSavedDraft(false), 2200);
    void syncDraftToFirestore(nextDraft);
    void syncSettingsToFirestore(branding, trainerProfile);
    void trackFirebaseEvent('save_draft', { language: formData.bahasa });
  };

  const handleOpenDraft = (draft: SavedProposalDraft) => {
    setFormData(normalizeFormData(draft.formData, branding));
    setAiContent(draft.aiContent);
    setActiveProposalId(draft.id);
    setActiveProposalStatus(draft.status || 'Draf');
    setIsEditMode(false);
    setErrorMessage(null);
    setActiveTab('editor');
  };

  const handleUpdateDraftStatus = (id: string, status: ProposalStatus) => {
    if (id === activeProposalId) {
      setActiveProposalStatus(status);
    }
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d)));
    void updateDraftStatusInFirestore(id, status);
  };

  const handleDeleteDraft = (id: string) => {
    if (id === activeProposalId) {
      setActiveProposalId(null);
    }
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    void deleteDraftFromFirestore(id);
  };

  const handleExportDocx = async () => {
    if (!aiContent) return;
    setIsExportingDocx(true);
    setErrorMessage(null);
    try {
      await exportProposalToDocx(formData, aiContent, branding, trainerProfile);
      void trackFirebaseEvent('export_word', { language: formData.bahasa });
    } catch (err) {
      console.error('Word export failed:', err);
      setErrorMessage(
        formData.bahasa === 'english'
          ? 'Failed to generate Word (.docx) file.'
          : 'Gagal menjana fail Word (.docx).'
      );
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleExportPdf = async () => {
    const target = documentRef.current;
    if (!target || !aiContent) return;

    if (isEditMode) {
      setIsEditMode(false);
      await new Promise((r) => setTimeout(r, 80));
    }

    const pageElements = Array.from(target.querySelectorAll<HTMLElement>('.a4-page'));
    if (pageElements.length === 0) return;

    setIsExportingPdf(true);
    setErrorMessage(null);

    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm

      for (let i = 0; i < pageElements.length; i++) {
        const pageEl = pageElements[i];
        const canvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: 1280,
          onclone: (clonedDoc, clonedPageEl) => {
            const stylesheets = clonedDoc.querySelectorAll('style, link[rel="stylesheet"]');
            stylesheets.forEach((node) => {
              if (node.tagName === 'LINK') {
                const href = node.getAttribute('href') || '';
                if (!href.includes('fonts.googleapis.com')) {
                  node.remove();
                }
              } else {
                node.remove();
              }
            });
            const safeStyle = clonedDoc.createElement('style');
            safeStyle.textContent = A4_PDF_SAFE_CSS;
            clonedDoc.head.appendChild(safeStyle);

            clonedPageEl.style.width = '210mm';
            clonedPageEl.style.minHeight = '297mm';
            clonedPageEl.style.margin = '0';
            if (clonedPageEl.parentElement) {
              clonedPageEl.parentElement.style.padding = '0';
              clonedPageEl.parentElement.style.margin = '0';
            }
          },
        });

        const imgData = canvas.toDataURL('image/png');
        const ratio = canvas.width / canvas.height;
        let renderWidth = pageWidth;
        let renderHeight = renderWidth / ratio;
        let offsetX = 0;

        if (renderHeight > pageHeight) {
          renderHeight = pageHeight;
          renderWidth = renderHeight * ratio;
          offsetX = (pageWidth - renderWidth) / 2;
        }

        if (i > 0) {
          pdf.addPage();
        }
        pdf.addImage(imgData, 'PNG', offsetX, 0, renderWidth, renderHeight);
      }

      const safeFilename =
        formData.namaProgram.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_') ||
        'Kertas_Kerja_Impak_Niaga';
      pdf.save(`${safeFilename}.pdf`);
      void trackFirebaseEvent('export_pdf', {
        language: formData.bahasa,
        pages: pageElements.length,
      });
    } catch (err: unknown) {
      console.error('PDF export failed:', err);
      setErrorMessage(
        formData.bahasa === 'english'
          ? 'Failed to generate PDF file. You can also use the Print button to save as PDF.'
          : 'Gagal menjana fail PDF. Anda juga boleh menggunakan butang Cetak untuk simpan sebagai PDF.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={formData.bahasa}
        hasProposal={Boolean(aiContent)}
        isExportingPdf={isExportingPdf}
        onExportPdf={handleExportPdf}
        draftsCount={drafts.length}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {activeTab === 'editor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-4 xl:col-span-4 lg:sticky lg:top-24">
              <ProposalForm
                formData={formData}
                onChange={setFormData}
                onSubmit={handleGenerate}
                onLoadSample={handleLoadSample}
                onReset={handleReset}
                isGenerating={isGenerating}
                hasProposal={Boolean(aiContent)}
                errorMessage={errorMessage}
                trainerCvEnabled={trainerProfile.enabled}
                onToggleTrainerCv={(enabled) =>
                  setTrainerProfile((prev) => ({ ...prev, enabled }))
                }
                onOpenBrandingTab={() => setActiveTab('branding')}
              />
            </div>

            <div ref={previewContainerRef} className="lg:col-span-8 xl:col-span-8">
              {isGenerating && !aiContent ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 space-y-6">
                  <div className="space-y-3 max-w-md mx-auto text-center">
                    <div className="h-5 w-48 bg-slate-200 rounded animate-pulse mx-auto" />
                    <div className="h-3.5 w-72 bg-slate-100 rounded animate-pulse mx-auto" />
                  </div>
                  <div className="max-w-2xl mx-auto space-y-4 pt-6 border-t border-slate-100">
                    <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-11/12 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-4/5 bg-slate-100 rounded animate-pulse" />
                    <div className="pt-4 h-4 w-44 bg-slate-200 rounded animate-pulse" />
                    <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
                  </div>
                </div>
              ) : aiContent ? (
                <A4DocumentPreview
                  formData={formData}
                  aiContent={aiContent}
                  branding={branding}
                  trainerProfile={trainerProfile}
                  onUpdateAiContent={setAiContent}
                  isEditMode={isEditMode}
                  onToggleEditMode={() => setIsEditMode((prev) => !prev)}
                  onSaveDraft={handleSaveDraft}
                  justSavedDraft={justSavedDraft}
                  onExportPdf={handleExportPdf}
                  isExportingPdf={isExportingPdf}
                  onExportDocx={handleExportDocx}
                  isExportingDocx={isExportingDocx}
                  onRefineSection={handleRefineSection}
                  refiningSection={refiningSection}
                  documentRef={documentRef}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl px-6 py-20 sm:py-28 flex flex-col items-center justify-center text-center">
                  <div className="h-12 w-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-5 text-navy">
                    <FileText className="h-6 w-6" />
                  </div>
                  <h2 className="font-display text-lg font-semibold text-navy max-w-md text-balance">
                    {UI.emptyStateTitle}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 max-w-md leading-relaxed">
                    {UI.emptyStateSubtitle}
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="mt-6 inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-navy hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span>{UI.emptyStateAction}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'branding' && (
          <BrandingTrainerView
            language={formData.bahasa}
            branding={branding}
            onChangeBranding={setBranding}
            trainerProfile={trainerProfile}
            onChangeTrainerProfile={setTrainerProfile}
            onBackToEditor={() => setActiveTab('editor')}
          />
        )}

        {activeTab === 'drafts' && (
          <DraftsView
            drafts={drafts}
            language={formData.bahasa}
            onOpenDraft={handleOpenDraft}
            onUpdateStatus={handleUpdateDraftStatus}
            onDeleteDraft={handleDeleteDraft}
            onBackToEditor={() => setActiveTab('editor')}
          />
        )}

        {activeTab === 'guide' && (
          <FormatGuideView
            language={formData.bahasa}
            onStartBuilding={() => setActiveTab('editor')}
          />
        )}
      </main>

      <footer className="no-print bg-white border-t border-slate-200 py-5 mt-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>&copy; {new Date().getFullYear()} {branding.companyName}</span>
          <span>{UI.footerText}</span>
        </div>
      </footer>
    </div>
  );
}
