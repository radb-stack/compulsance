"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Wrench,
  Trash2,
  Upload,
  Download,
  X,
} from "lucide-react";

type SpecMaster = {
  id: string;
  organization_id: string;
  discipline_group?: string | null;
  material_product?: string | null;
  standard_code: string;
  parameter_name: string;
  unit: string;
  min_limit: number | null;
  max_limit: number | null;
  measurement_uncertainty: string | null;
  test_method: string;
  is_accredited: boolean;
};

type ParsedRow = {
  discipline_group?: string;
  material_product?: string;
  standard_code: string;
  parameter_name: string;
  unit: string;
  min_limit: number | null;
  max_limit: number | null;
  test_method: string;
  is_accredited: boolean;
};

type Instrument = {
  id: string;
  organization_id: string;
  instrument_code: string;
  name: string;
  calibration_due_date: string;
  certificate_url?: string | null;
  status: "ACTIVE" | "OUT_OF_CALIBRATION" | "MAINTENANCE";
};

export default function SpecMasterPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;

  const [specs, setSpecs] = useState<SpecMaster[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [previewRows, setPreviewRows] = useState<ParsedRow[]>([]);
  const [pdfStartPage, setPdfStartPage] = useState(1);
  const [pdfEndPage, setPdfEndPage] = useState(250);
  const [scanStatus, setScanStatus] = useState("");
  const [skippedDuplicates, setSkippedDuplicates] = useState<string[]>([]);
  const [discFilter, setDiscFilter] = useState("ALL");
  const [matFilter, setMatFilter] = useState("ALL");
  const [paramFilter, setParamFilter] = useState("ALL");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "ACCREDITED" | "NON_ACCREDITED">("ALL");
  const [specPage, setSpecPage] = useState(1);
  const [editingSpec, setEditingSpec] = useState<SpecMaster | null>(null);
  const [editingInst, setEditingInst] = useState<Instrument | null>(null);
  const [skippedInstDups, setSkippedInstDups] = useState<string[]>([]);
  const SPEC_PAGE_SIZE = 30;
  const [defaultStandard, setDefaultStandard] = useState("IS 10500 / FSSAI");
  const [importMode, setImportMode] = useState<"ACCREDITED" | "NON_ACCREDITED">("ACCREDITED");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [newSpec, setNewSpec] = useState({
    standard_code: "IS 10500:2012",
    parameter_name: "",
    unit: "",
    min_limit: "",
    max_limit: "",
    measurement_uncertainty: "± 0.05",
    test_method: "",
    is_accredited: true,
  });

  const [newInst, setNewInst] = useState({
    instrument_code: "",
    name: "",
    calibration_due_date: "",
    certificate_url: "",
    status: "ACTIVE" as Instrument["status"],
  });

  const fetchAll = async () => {
    if (!orgId) return;
    setLoading(true);
    const [{ data: specData }, { data: instData }] = await Promise.all([
      Promise.all([
        supabase.from("spec_masters").select("*").eq("organization_id", orgId).order("id", { ascending: true }).range(0, 999),
        supabase.from("spec_masters").select("*").eq("organization_id", orgId).order("id", { ascending: true }).range(1000, 2999),
      ]).then(([r1, r2]) => ({ data: [...(r1.data || []), ...(r2.data || [])] })),
      supabase.from("instruments").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }),
    ]);
    if (specData) setSpecs(specData as SpecMaster[]);
    if (instData) setInstruments(instData as Instrument[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
  }, [orgId]);

  const loadScript = (src: string) =>
    new Promise<void>((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });

  const handleDownloadTemplate = () => {
    if (importMode === "NON_ACCREDITED") {
      const csvNonAcc = ["Standard,Parameter,Unit,MinLimit,MaxLimit,TestMethod,Accredited", "FSSAI Manual,Residual Free Chlorine,mg/L,0.2,1.0,IS 3025 (Part 26),No", "IS 10500:2012,Odour & Taste,Qualitative,0,0,IS 3025 (Part 5 & 8),No"].join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csvNonAcc], { type: "text/csv;charset=utf-8;" }));
      a.download = "Compulsance_Non_Accredited_Template.csv";
      a.click();
      return;
    }
    const csv = [
      "Standard,Parameter,Unit,MinLimit,MaxLimit,TestMethod,Accredited",
      "IS 10500:2012,pH Value at 25C,pH units,6.5,8.5,IS 3025 (Part 11),Yes",
      "IS 10500:2012,Total Dissolved Solids,mg/L,0,500,IS 3025 (Part 16),Yes",
      "FSSAI Dairy,Aerobic Plate Count,cfu/ml,0,500,IS 5402 (Part 1),Yes",
      "FSSAI Manual,Residual Free Chlorine,mg/L,0.2,1.0,IS 3025 (Part 26),No",
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Compulsance_NABL_Scope_Template.csv";
    a.click();
  };

  
  const makeSpecKey = (d: string, m: string, p: string, tm: string, acc: boolean) =>
    [d, m, p, tm, acc ? "ACC" : "NONACC"]
      .map((x) => (x || "").toLowerCase().replace(/\s+/g, " ").trim())
      .join("|");

  const filterDuplicateRows = (rows: ParsedRow[]) => {
    const existingKeys = new Set(
      specs.map((sp) =>
        makeSpecKey(
          sp.discipline_group || "GENERAL TESTING",
          sp.material_product || sp.standard_code,
          sp.parameter_name,
          sp.test_method,
          sp.is_accredited
        )
      )
    );
    const seenInBatch = new Set<string>();
    const unique: ParsedRow[] = [];
    const dups: string[] = [];

    for (const r of rows) {
      const k = makeSpecKey(
        r.discipline_group || "GENERAL TESTING",
        r.material_product || r.standard_code,
        r.parameter_name,
        r.test_method,
        r.is_accredited
      );
      if (existingKeys.has(k) || seenInBatch.has(k)) {
        dups.push(`${r.parameter_name} (${r.material_product || r.standard_code} — ${r.test_method})`);
      } else {
        seenInBatch.add(k);
        unique.push(r);
      }
    }
    setSkippedDuplicates(dups);
    return unique;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingFile(true);
    setMessage(null);
    setPreviewRows([]);
    setSkippedDuplicates([]);

    try {
      const name = file.name.toLowerCase();

      if (name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
        const xlsxUrl = atob("aHR0cHM6Ly9jZG4uc2hlZXRqcy5jb20veGxzeC0wLjIwLjMvcGFja2FnZS9kaXN0L3hsc3guZnVsbC5taW4uanM=");
await loadScript(xlsxUrl);
        const XLSX = (window as unknown as { XLSX: any }).XLSX;
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const jsonRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, { defval: "" });

        const mapped = jsonRows
          .map((r): ParsedRow | null => {
            const keys = Object.keys(r);
            const get = (re: RegExp) => {
              const k = keys.find((key) => re.test(key));
              return k ? String(r[k]).trim() : "";
            };
            const parameter_name = get(/param|test|component|characteristic|analyte/i);
            if (!parameter_name) return null;
            const minVal = get(/min|lower/i);
            const maxVal = get(/max|upper|limit/i);
            const accVal = get(/accredit|nabl|scope/i);
            return {
              discipline_group: get(/discipline|group/i) || "GENERAL TESTING",
              material_product: get(/material|product|matrix/i) || defaultStandard,
              standard_code: get(/standard|product|matrix/i) || defaultStandard,
              parameter_name,
              unit: get(/unit|uom/i) || "mg/L",
              min_limit: minVal !== "" && !isNaN(Number(minVal)) ? Number(minVal) : 0,
              max_limit: maxVal !== "" && !isNaN(Number(maxVal)) ? Number(maxVal) : null,
              test_method: get(/method|protocol|specification/i) || "As per Lab SOP",
              is_accredited: importMode === "NON_ACCREDITED" ? false : (accVal ? !/no|false|non/i.test(accVal) : true),
            };
          })
          .filter((x): x is ParsedRow => x !== null);

        setPreviewRows(filterDuplicateRows(mapped));
      } else if (name.endsWith(".pdf")) {
        const pdfBase = atob("aHR0cHM6Ly9jZG5qcy5jbG91ZGZsYXJlLmNvbS9hamF4L2xpYnMvcGRmLmpzLzMuMTEuMTc0");
        await loadScript(`${pdfBase}/pdf.min.js`);
        const pdfjsLib = (window as unknown as { pdfjsLib: any }).pdfjsLib;
        pdfjsLib.GlobalWorkerOptions.workerSrc = `${pdfBase}/pdf.worker.min.js`;

        const buf = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        const startP = Math.max(1, Math.min(pdfStartPage, pdf.numPages));
        const endP = Math.max(startP, Math.min(pdfEndPage, pdf.numPages));

        type TextCell = { str: string; x: number; y: number };
        const extracted: ParsedRow[] = [];
        let lastDisc = "GENERAL TESTING";
        let lastMat = defaultStandard;

        for (let p = startP; p <= endP; p++) {
          setScanStatus(`Scanning page ${p} of ${endP} (${extracted.length} parameters found)...`);
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          const items: TextCell[] = content.items
            .map((it: { str: string; transform: number[] }) => ({
              str: it.str.trim(),
              x: it.transform[4],
              y: it.transform[5],
            }))
            .filter((it: TextCell) => it.str.length > 0 && !/^(ATORIE|FORTES)$/i.test(it.str));

          const headerSno = items.find((it) => /^S\.No\.?$/i.test(it.str));
          if (!headerSno) continue;

          const headerBand = items.filter((it) => Math.abs(it.y - headerSno.y) <= 30);
          const xSno = headerSno.x;
          const xDisc = headerBand.find((it) => /Discipline/i.test(it.str))?.x ?? (xSno + 32);
          const xMat = headerBand.find((it) => /Materials/i.test(it.str))?.x ?? (xDisc + 85);
          const xComp = headerBand.find((it) => /Component/i.test(it.str))?.x ?? (xMat + 115);
          const xMeth = headerBand.find((it) => /Test\s*Method/i.test(it.str))?.x ?? (xComp + 125);
          const col6Item = headerBand.find((it) => /^Range/i.test(it.str));
          const xRange = col6Item ? col6Item.x : 9999;

          // Use midpoints between header X coordinates so wrapped left-aligned cells never bleed across columns
          const bDisc = (xSno + xDisc) / 2;
          const bMat = (xDisc + xMat) / 2;
          const bComp = (xMat + xComp) / 2;
          const bMeth = (xComp + xMeth) / 2;
          const bRange = xRange < 9999 ? (xMeth + xRange) / 2 : 9999;

          const headerBottomY = Math.min(...headerBand.map((it) => it.y)) - 6;

          const rowAnchors = items
            .filter((it) => it.x < bDisc && it.y < headerBottomY && it.y > 55 && /^\d{1,4}$/.test(it.str))
            .sort((a, b) => b.y - a.y);

          for (let i = 0; i < rowAnchors.length; i++) {
            const topY = i === 0 ? headerBottomY : (rowAnchors[i - 1].y + rowAnchors[i].y) / 2;
            const bottomY = i + 1 < rowAnchors.length ? (rowAnchors[i].y + rowAnchors[i + 1].y) / 2 : 55;

            const rowCells = items
              .filter((it) => it.y <= topY && it.y > bottomY && it.x >= bDisc)
              .sort((a, b) => b.y - a.y || a.x - b.x);

            const cleanJoin = (arr: TextCell[]) => arr.map((c) => c.str).join(" ").replace(/\s+/g, " ").trim();

            const rawDisc = cleanJoin(rowCells.filter((c) => c.x >= bDisc && c.x < bMat));
            const rawProd = cleanJoin(rowCells.filter((c) => c.x >= bMat && c.x < bComp));
            const col4Param = cleanJoin(rowCells.filter((c) => c.x >= bComp && c.x < bMeth));
            const col5Method = cleanJoin(rowCells.filter((c) => c.x >= bMeth && c.x < bRange));
            const col6Range = bRange < 9999 ? cleanJoin(rowCells.filter((c) => c.x >= bRange)) : "";

            if (rawDisc) lastDisc = rawDisc;
            if (rawProd) lastMat = rawProd;
            const col2Disc = rawDisc || lastDisc;
            const col3Product = rawProd || lastMat;

            if (!col4Param && !col5Method) continue;

            const unitMatch = col6Range.match(/\b(cfu\/gm\/ml|cfu\/ml|mg\/L|mg\/kg|ppm|ppb|NTU|pH|%)\b/i);
            const isQualitative = /qualitative|present|absent|pass\/fail/i.test(col6Range);

            extracted.push({
              discipline_group: (col2Disc || "GENERAL TESTING").slice(0, 150),
              material_product: (col3Product || defaultStandard).slice(0, 180),
              standard_code: (col3Product || defaultStandard).slice(0, 120),
              parameter_name: (col4Param || "Parameter").slice(0, 180),
              unit: col6Range ? (isQualitative ? "Present / Absent" : unitMatch ? unitMatch[1] : "As per Scope") : "As per Method",
              min_limit: 0,
              max_limit: null,
              test_method: (col5Method || "As per NABL Scope").slice(0, 220),
              is_accredited: importMode === "ACCREDITED",
            });
          }
        }

        // Deduplicate exact identical rows across pages
        const seenKeys = new Set<string>();
        const uniqueExtracted = extracted.filter((r) => {
          const k = `${r.discipline_group}|${r.material_product}|${r.parameter_name}|${r.test_method}`.toLowerCase().replace(/\s+/g, " ");
          if (seenKeys.has(k)) return false;
          seenKeys.add(k);
          return true;
        });

        setPreviewRows(filterDuplicateRows(uniqueExtracted));
      } else {
        setMessage({ type: "error", text: "Please upload an .xlsx, .xls, .csv, or .pdf file." });
      }
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to parse file" });
    }
    setParsingFile(false);
  };
  const handleConfirmImport = async () => {
    if (!orgId || previewRows.length === 0) return;
    setSaving(true);

    const [{ data: db1 }, { data: db2 }] = await Promise.all([
      supabase.from("spec_masters").select("discipline_group, material_product, standard_code, parameter_name, test_method, is_accredited").eq("organization_id", orgId).range(0, 999),
      supabase.from("spec_masters").select("discipline_group, material_product, standard_code, parameter_name, test_method, is_accredited").eq("organization_id", orgId).range(1000, 2999),
    ]);
    const liveExisting = [...(db1 || []), ...(db2 || [])];
    const liveKeys = new Set(
      liveExisting.map((sp: any) =>
        makeSpecKey(
          sp.discipline_group || "GENERAL TESTING",
          sp.material_product || sp.standard_code,
          sp.parameter_name,
          sp.test_method,
          Boolean(sp.is_accredited)
        )
      )
    );

    const seenInImport = new Set<string>();
    const uniqueRows: ParsedRow[] = [];
    const confirmDups: string[] = [...skippedDuplicates];

    for (const r of previewRows) {
      const k = makeSpecKey(
        r.discipline_group || "GENERAL TESTING",
        r.material_product || r.standard_code,
        r.parameter_name,
        r.test_method,
        r.is_accredited
      );
      if (liveKeys.has(k) || seenInImport.has(k)) {
        confirmDups.push(`${r.parameter_name} (${r.material_product || r.standard_code} — ${r.test_method})`);
      } else {
        seenInImport.add(k);
        uniqueRows.push(r);
      }
    }

    setSkippedDuplicates(confirmDups);

    if (uniqueRows.length === 0) {
      setMessage({
        type: "error",
        text: `All ${confirmDups.length} parameter(s) in this file already exist in Spec Master — 0 new rows imported.`,
      });
      setPreviewRows([]);
      setSaving(false);
      return;
    }

    const fullPayload = uniqueRows.map((r) => ({
      organization_id: orgId,
      discipline_group: r.discipline_group || "GENERAL TESTING",
      material_product: r.material_product || r.standard_code,
      standard_code: r.standard_code,
      parameter_name: r.parameter_name,
      unit: r.unit,
      min_limit: r.min_limit,
      max_limit: r.max_limit,
      measurement_uncertainty: "± 5%",
      test_method: r.test_method,
      is_accredited: r.is_accredited,
    }));

    let error = null;
    for (let i = 0; i < fullPayload.length; i += 400) {
      const res = await supabase.from("spec_masters").insert(fullPayload.slice(i, i + 400));
      if (res.error) { error = res.error; break; }
    }

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "spec_masters",
        record_id: orgId,
        action: "INSERT",
        new_value: { imported_count: fullPayload.length, skipped_duplicates: confirmDups.length },
        reason_for_change: `Uploaded ${fullPayload.length} unique parameters (${confirmDups.length} duplicates skipped)`,
      });
      setMessage({
        type: "success",
        text: `Imported ${fullPayload.length} new parameter(s) into Spec Master!${confirmDups.length > 0 ? ` (${confirmDups.length} duplicate(s) skipped)` : ""}`,
      });
      setPreviewRows([]);
      if (confirmDups.length === 0) setShowUploadModal(false);
      fetchAll();
    }
    setSaving(false);
  };

  const handleAddSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    const payload = {
      organization_id: orgId,
      standard_code: newSpec.standard_code.trim(),
      parameter_name: newSpec.parameter_name.trim(),
      unit: newSpec.unit.trim(),
      min_limit: newSpec.min_limit !== "" ? Number(newSpec.min_limit) : null,
      max_limit: newSpec.max_limit !== "" ? Number(newSpec.max_limit) : null,
      measurement_uncertainty: newSpec.measurement_uncertainty.trim() || null,
      test_method: newSpec.test_method.trim(),
      is_accredited: newSpec.is_accredited,
    };
    const { error } = await supabase.from("spec_masters").insert(payload);
    if (!error) {
      setNewSpec({
        standard_code: "IS 10500:2012",
        parameter_name: "",
        unit: "",
        min_limit: "",
        max_limit: "",
        measurement_uncertainty: "± 0.05",
        test_method: "",
        is_accredited: true,
      });
      setMessage({ type: "success", text: `Added "${payload.parameter_name}".` });
      fetchAll();
    }
    setSaving(false);
  };

  const handleDeleteSpec = async (id: string) => {
    await supabase.from("spec_masters").delete().eq("id", id);
    fetchAll();
  };

  const handleSeedInstruments = async () => {
    if (!orgId) return;
    setSaving(true);
    setSkippedInstDups([]);
    const seeds = [
      { instrument_code: "INST-AUTO-01", name: "Roche Cobas Biochemistry Analyzer", calibration_due_date: "2027-12-31", status: "ACTIVE" },
      { instrument_code: "INST-HPLC-02", name: "Bio-Rad D-10 HbA1c Analyzer", calibration_due_date: "2027-10-15", status: "ACTIVE" },
      { instrument_code: "INST-CENT-03", name: "Refrigerated Centrifuge (Expired Demo)", calibration_due_date: "2025-01-10", status: "OUT_OF_CALIBRATION" },
    ];
    const existing = new Set(instruments.map((i) => i.instrument_code.trim().toLowerCase()));
    const toInsert = seeds.filter((sd) => !existing.has(sd.instrument_code.toLowerCase()));
    const skipped = seeds.filter((sd) => existing.has(sd.instrument_code.toLowerCase())).map((sd) => sd.instrument_code + " (" + sd.name + ")");
    setSkippedInstDups(skipped);
    if (toInsert.length === 0) {
      setMessage({ type: "error", text: "All 3 sample instruments already exist — 0 duplicates added." });
      setSaving(false);
      return;
    }
    await supabase.from("instruments").insert(toInsert.map((x) => ({ organization_id: orgId, ...x })));
    setMessage({ type: "success", text: "Loaded " + toInsert.length + " sample instrument(s)!" + (skipped.length ? " (" + skipped.length + " duplicate(s) skipped)" : "") });
    fetchAll();
    setSaving(false);
  };

  const handleAddInstrument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    const code = newInst.instrument_code.trim();
    if (instruments.some((i) => i.instrument_code.trim().toLowerCase() === code.toLowerCase())) {
      setMessage({ type: "error", text: 'Duplicate Instrument ID "' + code + '" already exists.' });
      return;
    }
    setSaving(true);
    const isExpired = new Date(newInst.calibration_due_date) < new Date();
    const { error } = await supabase.from("instruments").insert({
      organization_id: orgId,
      instrument_code: code,
      name: newInst.name.trim(),
      calibration_due_date: newInst.calibration_due_date,
      certificate_url: newInst.certificate_url.trim() || null,
      status: isExpired ? "OUT_OF_CALIBRATION" : "ACTIVE",
    });
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setNewInst({ instrument_code: "", name: "", calibration_due_date: "", certificate_url: "", status: "ACTIVE" });
      setMessage({ type: "success", text: 'Instrument "' + code + '" registered.' });
      fetchAll();
    }
    setSaving(false);
  };

  const handleSaveEditInstrument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInst) return;
    const code = editingInst.instrument_code.trim();
    if (instruments.some((i) => i.id !== editingInst.id && i.instrument_code.trim().toLowerCase() === code.toLowerCase())) {
      setMessage({ type: "error", text: 'Another instrument already uses ID "' + code + '".' });
      return;
    }
    setSaving(true);
    const isExpired = new Date(editingInst.calibration_due_date) < new Date();
    const { error } = await supabase.from("instruments").update({
      instrument_code: code,
      name: editingInst.name.trim(),
      calibration_due_date: editingInst.calibration_due_date,
      status: isExpired ? "OUT_OF_CALIBRATION" : "ACTIVE",
    }).eq("id", editingInst.id);
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setMessage({ type: "success", text: 'Updated instrument "' + code + '".' });
      setEditingInst(null);
      fetchAll();
    }
    setSaving(false);
  };

  const handleDeleteInstrument = async (inst: Instrument) => {
    if (!window.confirm('Remove instrument "' + inst.instrument_code + ' — ' + inst.name + '"?')) return;
    const { error } = await supabase.from("instruments").delete().eq("id", inst.id);
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setMessage({ type: "success", text: 'Removed instrument "' + inst.instrument_code + '".' });
      fetchAll();
    }
  };

  const handleDownloadInstrumentTemplate = () => {
    const csv = "InstrumentID,EquipmentName,CalibrationDueDate\nINST-GCMS-04,Agilent 7890B GC-MS System,2027-11-30\nINST-BAL-05,Mettler Toledo Analytical Balance,2027-08-15";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    a.download = "Compulsance_Equipment_Template.csv";
    a.click();
  };

  const handleInstrumentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !orgId) return;
    setSaving(true);
    setSkippedInstDups([]);
    try {
      const xlsxUrl = atob("aHR0cHM6Ly9jZG4uc2hlZXRqcy5jb20veGxzeC0wLjIwLjMvcGFja2FnZS9kaXN0L3hsc3guZnVsbC5taW4uanM=");
      await loadScript(xlsxUrl);
      const XLSX = (window as unknown as { XLSX: any }).XLSX;
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
      const existing = new Set(instruments.map((i) => i.instrument_code.trim().toLowerCase()));
      const seen = new Set<string>();
      const toInsert: { organization_id: string; instrument_code: string; name: string; calibration_due_date: string; status: string }[] = [];
      const dups: string[] = [];
      for (const r of rows) {
        const keys = Object.keys(r);
        const get = (re: RegExp) => { const k = keys.find((x) => re.test(x)); return k ? String(r[k]).trim() : ""; };
        const code = get(/id|code|inst/i);
        const name = get(/name|equip|instrument|desc/i);
        let due = get(/due|date|valid|cal/i);
        const m = due.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (m) due = m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
        if (!code || !name || !due) continue;
        const k = code.toLowerCase();
        if (existing.has(k) || seen.has(k)) dups.push(code + " (" + name + ")");
        else { seen.add(k); toInsert.push({ organization_id: orgId, instrument_code: code, name, calibration_due_date: due, status: new Date(due) < new Date() ? "OUT_OF_CALIBRATION" : "ACTIVE" }); }
      }
      setSkippedInstDups(dups);
      if (toInsert.length === 0) setMessage({ type: "error", text: dups.length ? "All " + dups.length + " instrument(s) already exist — 0 imported." : "No valid rows found." });
      else {
        const { error } = await supabase.from("instruments").insert(toInsert);
        if (error) setMessage({ type: "error", text: error.message });
        else { setMessage({ type: "success", text: "Imported " + toInsert.length + " new instrument(s)!" + (dups.length ? " (" + dups.length + " duplicate(s) skipped)" : "") }); fetchAll(); }
      }
    } catch (err: unknown) { setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to parse file" }); }
    setSaving(false);
  };

  
  const handleSaveEditSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpec) return;
    setSaving(true);
    const { error } = await supabase.from("spec_masters").update({
      discipline_group: editingSpec.discipline_group?.trim() || "GENERAL TESTING",
      material_product: editingSpec.material_product?.trim() || editingSpec.standard_code,
      standard_code: editingSpec.material_product?.trim() || editingSpec.standard_code,
      parameter_name: editingSpec.parameter_name.trim(),
      test_method: editingSpec.test_method.trim(),
      unit: editingSpec.unit.trim(),
      min_limit: editingSpec.min_limit,
      max_limit: editingSpec.max_limit,
      is_accredited: editingSpec.is_accredited,
    }).eq("id", editingSpec.id);
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setMessage({ type: "success", text: "Updated specification: " + editingSpec.parameter_name });
      setEditingSpec(null);
      fetchAll();
    }
    setSaving(false);
  };

  const matchesSpecQuery = (s: SpecMaster) => {
    if (scopeFilter === "ACCREDITED" && !s.is_accredited) return false;
    if (scopeFilter === "NON_ACCREDITED" && s.is_accredited) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return `${s.discipline_group || ""} ${s.material_product || s.standard_code} ${s.parameter_name} ${s.test_method}`.toLowerCase().includes(q);
  };

  const availDiscs = Array.from(new Set(specs.filter((s) => matchesSpecQuery(s) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter) && (methodFilter === "ALL" || s.test_method === methodFilter)).map((s) => s.discipline_group || "GENERAL").filter(Boolean))).sort();
  const availMats = Array.from(new Set(specs.filter((s) => matchesSpecQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter) && (methodFilter === "ALL" || s.test_method === methodFilter)).map((s) => s.material_product || s.standard_code || "General").filter(Boolean))).sort();
  const availParams = Array.from(new Set(specs.filter((s) => matchesSpecQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (methodFilter === "ALL" || s.test_method === methodFilter)).map((s) => s.parameter_name).filter(Boolean))).sort();
  const availMethods = Array.from(new Set(specs.filter((s) => matchesSpecQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter)).map((s) => s.test_method || "As per Method").filter(Boolean))).sort();

  const filteredSpecs = specs.filter((s) => {
    const d = s.discipline_group || "GENERAL";
    const m = s.material_product || s.standard_code || "General";
    if (discFilter !== "ALL" && d !== discFilter) return false;
    if (matFilter !== "ALL" && m !== matFilter) return false;
    if (paramFilter !== "ALL" && s.parameter_name !== paramFilter) return false;
    if (methodFilter !== "ALL" && (s.test_method || "As per Method") !== methodFilter) return false;
    return matchesSpecQuery(s);
  });
  const totalSpecPages = Math.max(1, Math.ceil(filteredSpecs.length / SPEC_PAGE_SIZE));
  const safeSpecPage = Math.min(specPage, totalSpecPages);
  const paginatedSpecs = filteredSpecs.slice((safeSpecPage - 1) * SPEC_PAGE_SIZE, safeSpecPage * SPEC_PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#0D9488]" />
            Dynamic Spec &amp; Method Master
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload an Excel (.xlsx/.csv) or NABL Scope PDF file, or add individual IS / FSSAI test limits.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPreviewRows([]);
            setShowUploadModal(true);
          }}
          className="inline-flex items-center gap-2 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-sm"
        >
          <Upload className="w-4 h-4" />
          Upload Excel (.xlsx / .csv) or NABL PDF
        </button>
      </div>

      {showUploadModal && (
        <div className="bg-white rounded-xl border-2 border-[#0D9488] shadow-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Import NABL Scope (Excel, CSV, or PDF)</h2>
            <button type="button" onClick={() => setShowUploadModal(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>

          {React.createElement(React.Fragment, null, React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200" },
            React.createElement("div", { className: "flex items-center gap-2" },
              React.createElement("button", { type: "button", onClick: () => setImportMode("ACCREDITED"), className: `px-3 py-1.5 rounded-lg text-xs font-semibold border ${importMode === "ACCREDITED" ? "bg-[#0D9488] text-white border-[#0D9488]" : "bg-white text-slate-700 border-slate-300"}` }, "NABL Accredited Scope (PDF / Excel)"),
              React.createElement("button", { type: "button", onClick: () => setImportMode("NON_ACCREDITED"), className: `px-3 py-1.5 rounded-lg text-xs font-semibold border ${importMode === "NON_ACCREDITED" ? "bg-amber-600 text-white border-amber-600" : "bg-white text-slate-700 border-slate-300"}` }, "Non-Accredited Scope (Excel / CSV)")
            ),
            React.createElement("button", { type: "button", onClick: handleDownloadTemplate, className: "inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium px-3 py-1.5 rounded-lg" }, "Download ", importMode === "NON_ACCREDITED" ? "Non-Accredited" : "Accredited", " Excel/CSV Template")),
          React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-4 gap-4 items-end pt-3" },
            importMode === "ACCREDITED" && React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "PDF From Page"),
              React.createElement("input", { type: "number", min: 1, value: pdfStartPage, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPdfStartPage(Number(e.target.value) || 1), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })
            ),
            importMode === "ACCREDITED" && React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "PDF To Page"),
              React.createElement("input", { type: "number", min: 1, value: pdfEndPage, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPdfEndPage(Number(e.target.value) || 1), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })
            ),
            React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Default Standard / Product Group"),
              React.createElement("input", { type: "text", value: defaultStandard, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDefaultStandard(e.target.value), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })
            ),
            React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, importMode === "NON_ACCREDITED" ? "Select Excel / CSV (.xlsx, .csv)" : "Select File (.xlsx, .csv, .pdf)"),
              React.createElement("input", { type: "file", accept: importMode === "NON_ACCREDITED" ? ".xlsx,.xls,.csv" : ".xlsx,.xls,.csv,.pdf", onChange: handleFileUpload, className: "w-full text-xs text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-[#0D9488]" })
            )
          ))}

          {parsingFile && <div className="text-xs text-[#0D9488] font-medium">Reading file and extracting parameters...</div>}

          
          {skippedDuplicates.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1">
              <div className="font-bold">
                Skipped {skippedDuplicates.length} Duplicate Parameter(s) (Already exist in Spec Master or repeated in file):
              </div>
              <div className="max-h-24 overflow-y-auto text-[11px] text-amber-800 space-y-0.5 pl-2 border-l-2 border-amber-400">
                {skippedDuplicates.slice(0, 50).map((item, idx) => (
                  <div key={idx}>• {item}</div>
                ))}
                {skippedDuplicates.length > 50 && (
                  <div className="italic">...and {skippedDuplicates.length - 50} more duplicates</div>
                )}
              </div>
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-700">
                Preview ({previewRows.length} Parameters Extracted — Review before importing):
              </div>
              <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg">
                {React.createElement("table", { className: "w-full text-left text-xs" },
                  React.createElement("thead", { className: "bg-slate-50 border-b border-slate-200 text-slate-600" },
                    React.createElement("tr", null,
                      React.createElement("th", { className: "py-2 px-2" }, "Discipline / Group"),
                      React.createElement("th", { className: "py-2 px-2" }, "Materials or Products tested"),
                      React.createElement("th", { className: "py-2 px-2" }, "Component, parameter"),
                      React.createElement("th", { className: "py-2 px-2" }, "Test Method Specification"),
                      React.createElement("th", { className: "py-2 px-2" }, "Unit"),
                      React.createElement("th", { className: "py-2 px-2" }, "Min"),
                      React.createElement("th", { className: "py-2 px-2" }, "Max"),
                      React.createElement("th", { className: "py-2 px-2" }, "NABL"),
                      React.createElement("th", { className: "py-2 px-2 text-right" }, "Remove")
                    )
                  ),
                  React.createElement("tbody", { className: "divide-y divide-slate-100" },
                    previewRows.map((r, i) => React.createElement("tr", { key: i },
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "text", value: r.discipline_group || "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, discipline_group: e.target.value }; setPreviewRows(cp); }, className: "w-32 border border-slate-200 rounded px-2 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "text", value: r.material_product || r.standard_code, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, material_product: e.target.value, standard_code: e.target.value }; setPreviewRows(cp); }, className: "w-36 border border-slate-200 rounded px-2 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "text", value: r.parameter_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, parameter_name: e.target.value }; setPreviewRows(cp); }, className: "w-48 border border-slate-200 rounded px-2 py-1 font-medium text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "text", value: r.test_method, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, test_method: e.target.value }; setPreviewRows(cp); }, className: "w-36 border border-slate-200 rounded px-2 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "text", value: r.unit, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, unit: e.target.value }; setPreviewRows(cp); }, className: "w-24 border border-slate-200 rounded px-2 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "number", step: "any", value: r.min_limit ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, min_limit: e.target.value === "" ? null : Number(e.target.value) }; setPreviewRows(cp); }, className: "w-16 border border-slate-200 rounded px-1.5 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2" }, React.createElement("input", { type: "number", step: "any", value: r.max_limit ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, max_limit: e.target.value === "" ? null : Number(e.target.value) }; setPreviewRows(cp); }, className: "w-16 border border-slate-200 rounded px-1.5 py-1 text-xs" })),
                      React.createElement("td", { className: "py-1.5 px-2 text-center" }, React.createElement("input", { type: "checkbox", checked: r.is_accredited, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const cp = [...previewRows]; cp[i] = { ...r, is_accredited: e.target.checked }; setPreviewRows(cp); } })),
                      React.createElement("td", { className: "py-1.5 px-2 text-right" }, React.createElement("button", { type: "button", onClick: () => setPreviewRows(previewRows.filter((_, idx) => idx !== i)), className: "text-red-500 hover:underline text-xs" }, "Remove"))
                    ))
                  )
                )}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmImport}
                className="bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2 rounded-lg"
              >
                {saving ? "Importing..." : `Confirm & Import ${previewRows.length} Parameters`}
              </button>
            </div>
          )}
        </div>
      )}

      {message && (
        <div
          className={`p-3.5 rounded-lg border flex items-center gap-2 text-sm ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {message.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      <form onSubmit={handleAddSpec} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-800">Add Single Test Parameter</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Standard (e.g., IS 10500:2012)"
            value={newSpec.standard_code}
                        onChange={(e) => setNewSpec({ ...newSpec, standard_code: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Parameter Name"
            value={newSpec.parameter_name}
            onChange={(e) => setNewSpec({ ...newSpec, parameter_name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Unit (e.g., mg/L)"
            value={newSpec.unit}
            onChange={(e) => setNewSpec({ ...newSpec, unit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Test Method (e.g., IS 3025)"
            value={newSpec.test_method}
            onChange={(e) => setNewSpec({ ...newSpec, test_method: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="number"
            step="any"
            placeholder="Min Limit"
            value={newSpec.min_limit}
            onChange={(e) => setNewSpec({ ...newSpec, min_limit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="any"
            placeholder="Max Limit"
            value={newSpec.max_limit}
            onChange={(e) => setNewSpec({ ...newSpec, max_limit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="MU (e.g., ± 0.05)"
            value={newSpec.measurement_uncertainty}
            onChange={(e) => setNewSpec({ ...newSpec, measurement_uncertainty: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newSpec.is_accredited}
                onChange={(e) => setNewSpec({ ...newSpec, is_accredited: e.target.checked })}
                className="rounded border-slate-300 text-[#0D9488]"
              />
              NABL Accredited
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-medium px-3.5 py-2 rounded-lg"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-800">
              Configured Specifications ({filteredSpecs.length})
            </h2>
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs">
              {(["ALL", "ACCREDITED", "NON_ACCREDITED"] as const).map((mode) => {
                const labels = { ALL: "All Scopes", ACCREDITED: "Accredited", NON_ACCREDITED: "Non-Accredited" };
                const act = scopeFilter === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => { setScopeFilter(mode); setSpecPage(1); }}
                    className={"px-2.5 py-1 rounded-md font-semibold transition " + (act ? (mode === "NON_ACCREDITED" ? "bg-amber-600 text-white" : "bg-[#0D9488] text-white") : "text-slate-600 hover:bg-slate-200/70")}
                  >
                    {labels[mode]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search parameter, matrix or method..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSpecPage(1); }}
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {(discFilter !== "ALL" || matFilter !== "ALL" || paramFilter !== "ALL" || methodFilter !== "ALL" || scopeFilter !== "ALL" || search) && (
              <button
                type="button"
                onClick={() => { setDiscFilter("ALL"); setMatFilter("ALL"); setParamFilter("ALL"); setMethodFilter("ALL"); setScopeFilter("ALL"); setSearch(""); setSpecPage(1); }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={discFilter} onChange={(e) => { setDiscFilter(e.target.value); setSpecPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
            <option value="ALL">Discipline / Group ({availDiscs.length})</option>
            {availDiscs.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={matFilter} onChange={(e) => { setMatFilter(e.target.value); setSpecPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
            <option value="ALL">Materials or Products tested ({availMats.length})</option>
            {availMats.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={paramFilter} onChange={(e) => { setParamFilter(e.target.value); setSpecPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
            <option value="ALL">Component, parameter ({availParams.length})</option>
            {availParams.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={methodFilter} onChange={(e) => { setMethodFilter(e.target.value); setSpecPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
            <option value="ALL">Test Method Specification ({availMethods.length})</option>
            {availMethods.map((tm) => <option key={tm} value={tm}>{tm}</option>)}
          </select>
        </div>

        {editingSpec && (
          <form onSubmit={handleSaveEditSpec} className="bg-amber-50 rounded-xl border border-amber-300 p-4 space-y-3">
            <div className="text-xs font-bold text-amber-900">Edit Specification: {editingSpec.parameter_name}</div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
              <input type="text" placeholder="Discipline / Group" value={editingSpec.discipline_group || ""} onChange={(e) => setEditingSpec({ ...editingSpec, discipline_group: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
              <input type="text" placeholder="Materials or Products tested" value={editingSpec.material_product || editingSpec.standard_code} onChange={(e) => setEditingSpec({ ...editingSpec, material_product: e.target.value, standard_code: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
              <input type="text" required placeholder="Component, parameter *" value={editingSpec.parameter_name} onChange={(e) => setEditingSpec({ ...editingSpec, parameter_name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold" />
              <input type="text" required placeholder="Test Method Specification *" value={editingSpec.test_method} onChange={(e) => setEditingSpec({ ...editingSpec, test_method: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono" />
              <input type="number" step="any" placeholder="Min Limit" value={editingSpec.min_limit ?? ""} onChange={(e) => setEditingSpec({ ...editingSpec, min_limit: e.target.value === "" ? null : Number(e.target.value) })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
              <input type="number" step="any" placeholder="Max Limit" value={editingSpec.max_limit ?? ""} onChange={(e) => setEditingSpec({ ...editingSpec, max_limit: e.target.value === "" ? null : Number(e.target.value) })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
              <input type="text" required placeholder="Unit *" value={editingSpec.unit} onChange={(e) => setEditingSpec({ ...editingSpec, unit: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 px-2">
                <input type="checkbox" checked={editingSpec.is_accredited} onChange={(e) => setEditingSpec({ ...editingSpec, is_accredited: e.target.checked })} />
                NABL Accredited
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingSpec(null)} className="px-3 py-1 text-xs rounded border border-slate-300 bg-white text-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="px-3.5 py-1 text-xs font-semibold rounded bg-slate-900 text-white">Save Changes</button>
            </div>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-medium">Discipline / Group</th>
                <th className="py-2.5 px-3 font-medium">Materials or Products tested</th>
                <th className="py-2.5 px-3 font-medium">Component, parameter</th>
                <th className="py-2.5 px-3 font-medium">Test Method Specification</th>
                <th className="py-2.5 px-3 font-medium">Range</th>
                <th className="py-2.5 px-3 font-medium">NABL Scope</th>
                <th className="py-2.5 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Loading...
                  </td>
                </tr>
              ) : (
                paginatedSpecs.map((spec) => (
                  <tr key={spec.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-xs text-slate-600">{spec.discipline_group || "GENERAL"}</td>
                    <td className="py-2.5 px-3 text-xs font-medium text-slate-800">{spec.material_product || spec.standard_code}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{spec.parameter_name}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600">{spec.test_method}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-700">
                      {spec.min_limit ?? "—"} to {spec.max_limit ?? "—"}{" "}
                      <span className="text-slate-500">{spec.unit}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      {spec.is_accredited ? (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-teal-50 text-[#0D9488] border border-teal-200">
                          Accredited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Non-Accredited
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => setEditingSpec({ ...spec })} className="px-2 py-1 mr-1.5 rounded border border-slate-300 hover:bg-slate-100 text-xs text-slate-700">Edit</button>
                      <button type="button" onClick={() => handleDeleteSpec(spec.id)} className="text-slate-400 hover:text-red-600 align-middle" title="Delete Specification"><Trash2 className="w-4 h-4 inline" /></button>
                    </td>
                  </tr>
                ))
              )}
                        </tbody>
          </table>
        </div>
        {filteredSpecs.length > SPEC_PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <div>Showing {(safeSpecPage - 1) * SPEC_PAGE_SIZE + 1}–{Math.min(safeSpecPage * SPEC_PAGE_SIZE, filteredSpecs.length)} of {filteredSpecs.length} specifications</div>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safeSpecPage <= 1} onClick={() => setSpecPage((p) => Math.max(1, p - 1))} className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40">Previous</button>
              <span className="font-semibold text-slate-800">Page {safeSpecPage} of {totalSpecPages}</span>
              <button type="button" disabled={safeSpecPage >= totalSpecPages} onClick={() => setSpecPage((p) => Math.min(totalSpecPages, p + 1))} className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-base font-semibold text-slate-800 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-[#0D9488]" />
            <span>Calibrated Equipment Master ({instruments.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleDownloadInstrumentTemplate} className="inline-flex items-center gap-1 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium px-2.5 py-1.5 rounded-lg">
              <Download className="w-3.5 h-3.5" /> Template
            </button>
            <label className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#0D9488]" /> Upload Excel/CSV
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleInstrumentFileUpload} className="hidden" />
            </label>
            <button type="button" onClick={handleSeedInstruments} className="bg-teal-50 hover:bg-teal-100 text-[#0D9488] border border-teal-200 text-xs font-semibold px-3 py-1.5 rounded-lg">
              1-Click Load Sample Instruments
            </button>
          </div>
        </div>
        {skippedInstDups.length > 0 && (
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
            <span className="font-bold">Skipped {skippedInstDups.length} Duplicate Instrument(s): </span>
            {skippedInstDups.join(" • ")}
          </div>
        )}
        {editingInst && (
          <form onSubmit={handleSaveEditInstrument} className="bg-amber-50 rounded-xl border border-amber-300 p-4 space-y-3">
            <div className="text-xs font-bold text-amber-900">Edit Equipment: {editingInst.instrument_code}</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input type="text" required placeholder="Instrument ID *" value={editingInst.instrument_code} onChange={(e) => setEditingInst({ ...editingInst, instrument_code: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono" />
              <input type="text" required placeholder="Equipment Name *" value={editingInst.name} onChange={(e) => setEditingInst({ ...editingInst, name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
              <input type="date" required value={editingInst.calibration_due_date} onChange={(e) => setEditingInst({ ...editingInst, calibration_due_date: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingInst(null)} className="px-3 py-1 text-xs rounded border border-slate-300 bg-white text-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="px-3.5 py-1 text-xs font-semibold rounded bg-slate-900 text-white">Save Equipment</button>
            </div>
          </form>
        )}
        <form onSubmit={handleAddInstrument} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Code (e.g., INST-03)"
            value={newInst.instrument_code}
            onChange={(e) => setNewInst({ ...newInst, instrument_code: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Instrument Name"
            value={newInst.name}
            onChange={(e) => setNewInst({ ...newInst, name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="date"
            value={newInst.calibration_due_date}
            onChange={(e) => setNewInst({ ...newInst, calibration_due_date: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <button
            type="submit"
            disabled={saving}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 py-2 rounded-lg"
          >
            Register Instrument
          </button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 font-medium">Instrument ID</th>
                <th className="py-2 px-3 font-medium">Equipment Name</th>
                <th className="py-2 px-3 font-medium">Calibration Due</th>
                <th className="py-2 px-3 font-medium">Bench Status</th>
                <th className="py-2 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {instruments.map((inst) => {
                const expired =
                  new Date(inst.calibration_due_date) < new Date() || inst.status === "OUT_OF_CALIBRATION";
                return (
                  <tr key={inst.id}>
                    <td className="py-2 px-3 font-mono text-xs">{inst.instrument_code}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{inst.name}</td>
                    <td className="py-2 px-3 text-slate-600">{inst.calibration_due_date}</td>
                    <td className="py-2 px-3">
                      {expired ? (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-red-50 text-red-700 border border-red-200">
                          Calibration Expired (Locked)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Calibrated &amp; Active
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => setEditingInst({ ...inst })} className="px-2 py-1 mr-1.5 rounded border border-slate-300 hover:bg-slate-100 text-xs text-slate-700">Edit</button>
                      <button type="button" onClick={() => handleDeleteInstrument(inst)} className="text-slate-400 hover:text-red-600 align-middle" title="Remove Instrument"><Trash2 className="w-4 h-4 inline" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
              </div>
    </div>
  );
}
