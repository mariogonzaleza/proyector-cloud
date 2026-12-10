import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Upload, Plus, Trash2, Save, FileSpreadsheet, MapPin, Users, 
  Database, BarChart3, Settings2, Map as MapIcon, CheckCircle2, 
  AlertTriangle, X, Globe, Monitor, ArrowRightLeft, ChevronRight, 
  Target, RotateCcw, RefreshCw, Search, Download, 
  UploadCloud, Cloud, CloudOff, ArrowRight, History, FileUp,
  LayoutGrid, Calculator, ChevronLeft, Table as TableIcon,
  Layers, ListOrdered, ChevronDown, ChevronUp, Box, ShieldAlert,
  Hash, FileDown, MinusCircle, HardDrive, Star, Bookmark, LogOut,
  FileText, Building2, Home, Pencil, Copy, Lock, Unlock, Flag, Send, Info
} from 'lucide-react';

import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc, deleteDoc, onSnapshot, collection, getDocs } from 'firebase/firestore';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';

import {
  BOOTH_LIMIT, MARGEN_CORTE_750, CABECERAS_DISTRITALES_MEXICO, MUNICIPIOS_MEXICO,
  DEFAULT_EQUIP_CONFIG, DEFAULT_FOLIO_CONFIG,
} from './src/data/constantes.js';
import {
  p4, downloadBlob, estaCercaDelCorte750, nivelRiesgoCorte750, margenMinCorte750, textoMargenCorte750,
  calcularEquipamientoCasilla, formatearNombreFolio, f4, normalizarDistrito,
  obtenerFechaHoraArchivo, obtenerDistribucionArray, normalizarClave, claveManzana,
  claveLocalidad, claveCasillaUbicacion, normalizarCodigoCasillaINE, clasificarCategoriaCasillaINE, aplicarFuenteInstitucional, compararVersionesExtra, clasificarCambioExtra,
} from './src/utils/helpers.js';

// --- CONFIGURACIÓN DE ENTORNO ---
let app, auth, db;
let isCloudEnabled = false;

try {
  if (typeof __firebase_config !== 'undefined') {
    const firebaseConfig = typeof __firebase_config === 'string' ? JSON.parse(__firebase_config) : __firebase_config;
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    isCloudEnabled = true;
  }
} catch (err) {
  console.warn("Modo Local Activo: Entorno de nube no detectado.");
}

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

const AlertaConflictosDiseno = ({ conflictos, expandido, onToggle, onExportar, onQuitar, delRepositorio = [] }) => {
    if (!conflictos) return null;
    const sinConflictos = conflictos.total === 0;
    if (sinConflictos && !expandido) return null;
    return (
        <div className={`border-2 rounded-2xl px-6 py-4 mb-6 ${sinConflictos ? 'bg-white border-slate-200' : 'bg-amber-50 border-amber-300'}`}>
            <button onClick={onToggle} className="w-full flex items-start gap-4 text-left">
                {sinConflictos ? <CheckCircle2 className="w-6 h-6 text-slate-400 flex-shrink-0 mt-0.5" /> : <AlertTriangle className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />}
                <div className="flex-1">
                    <p className={`text-sm font-black uppercase tracking-wide ${sinConflictos ? 'text-slate-700' : 'text-amber-800'}`}>
                        {sinConflictos ? 'Tu diseño coincide con el padrón cargado' : 'Manzanas de tu armado que no vienen en este padrón'}
                    </p>
                    <p className={`text-xs mt-1 font-bold ${sinConflictos ? 'text-slate-500' : 'text-amber-700'}`}>
                        {sinConflictos ? <>Al cargar este padrón se comparó contra tu diseño guardado (Extraordinarias) y todas las manzanas asignadas (sede y Mz integrantes) siguen existiendo en él.{delRepositorio.length > 0 ? ` ${delRepositorio.length} de las manzanas en 0 vienen del repositorio porque este padrón no trae manzanas en 0.` : ''}</> : <>
                            {conflictos.desaparecidas.length} manzana(s) de tu armado no vienen en este padrón ni en el repositorio de manzanas en 0. No se borraron: siguen en su casilla contadas en 0 electores. Puede ser que se hayan dado de baja — revísalas con Cartografía y, si se confirma, quítalas con “Quitar”.
                        </>}
                    </p>
                </div>
                {expandido ? <ChevronUp className={`w-5 h-5 flex-shrink-0 ${sinConflictos ? 'text-slate-400' : 'text-amber-600'}`} /> : <ChevronDown className={`w-5 h-5 flex-shrink-0 ${sinConflictos ? 'text-slate-400' : 'text-amber-500'}`} />}
            </button>
            {expandido && !sinConflictos && (
                <div className="mt-4 pt-4 border-t border-amber-200 space-y-3">
                    {conflictos.desaparecidas.length > 0 && (
                        <div>
                            <p className="text-[10px] font-black text-amber-800 uppercase tracking-widest mb-1.5">Manzanas de tu armado que no vienen (se conservan en 0)</p>
                            <div className="flex flex-wrap gap-1.5">
                                {conflictos.desaparecidas.map((m, i) => (
                                    <span key={i} className="text-[10px] font-bold bg-white border-2 border-amber-200 text-amber-800 px-2 py-1 rounded-lg inline-flex items-center gap-2">
                                        {String(m.tipo)} · {m.rol} · Sec {p4(m.seccion)} · Loc {p4(m.localidad)} · Mz {p4(m.manzana)}
                                        {onQuitar && <button onClick={() => onQuitar(m)} className="text-[9px] font-black uppercase text-red-600 hover:text-red-700">Quitar</button>}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                    <button onClick={(e) => { e.stopPropagation(); onExportar(); }} className="bg-white hover:bg-amber-100 text-amber-800 border-2 border-amber-300 font-black text-[10px] uppercase tracking-widest px-4 py-2.5 rounded-xl flex items-center gap-2"><FileDown className="w-4 h-4" /> Descargar Excel de Conflictos</button>
                </div>
            )}
        </div>
    );
};

const AvisoImportacionJSON = ({ aviso, onClose, onExportar }) => {
    if (!aviso || aviso.noEncontradas.length === 0) return null;
    return (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-6 py-4 mb-6">
            <div className="flex items-start gap-4">
                <AlertTriangle className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                    <p className="text-sm font-black text-amber-700 uppercase tracking-wide">Tu respaldo trae manzanas que no vienen en el padrón</p>
                    <p className="text-xs text-amber-600 mt-1 font-bold">
                        Se cargaron {aviso.totalCargadas} de {aviso.totalOriginal} polígonos. {aviso.noEncontradas.length} manzana(s) referenciadas en el respaldo no vienen en el padrón cargado: se conservaron en tu armado contadas en 0 (revísalas en el aviso “Armado vs Padrón”).
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                        {aviso.noEncontradas.map((m, i) => (
                            <span key={i} className="text-[10px] font-bold bg-white border-2 border-amber-200 text-amber-700 px-2 py-1 rounded-lg">
                                {String(m.tipo)} · {m.rol} · Sec {p4(m.seccion)} · Loc {p4(m.localidad)} · Mz {p4(m.manzana)}
                            </span>
                        ))}
                    </div>
                    <div className="flex gap-2 mt-3">
                        <button onClick={onExportar} className="bg-amber-600 hover:bg-amber-700 text-white font-black text-[10px] uppercase tracking-widest px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-sm"><FileDown className="w-4 h-4" /> Descargar Excel</button>
                        <button onClick={onClose} className="bg-white border-2 border-amber-200 text-amber-700 font-black text-[10px] uppercase tracking-widest px-4 py-2.5 rounded-xl">Cerrar</button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const SeccionColapsable = ({ title, icon, isOpen, onToggle, children }) => (
    <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-300 overflow-hidden">
        <button onClick={onToggle} className="w-full flex items-center justify-between px-6 py-5 hover:bg-slate-50 transition-colors">
            <span className="text-base font-black uppercase text-slate-800 flex items-center gap-2">{icon} {title}</span>
            {isOpen ? <ChevronUp className="w-5 h-5 text-pink-600 flex-shrink-0" /> : <ChevronDown className="w-5 h-5 text-slate-400 flex-shrink-0" />}
        </button>
        {isOpen && <div className="px-6 pb-6">{children}</div>}
    </div>
);

// ===================== GRÁFICAS (Resumen Distrital) =====================
// Paleta del Manual INE (la misma del PDF). Pares validados para daltonismo: Oxford↔Beige,
// Oxford↔Gris medio, y la escala ordinal Gris → Gris medio → Oxford. El Beige y el Gris quedan
// bajo 3:1 contra blanco, así que TODA barra lleva su valor escrito (nunca solo el color).
const COLORES_GRAFICA = { oxford: '#454248', beige: '#C5A989', grisMedio: '#828A91', gris: '#B2B2B2' };

// Barras horizontales de una o dos series (p. ej. Padrón vs Lista). `etiqueta(fila, i)` permite
// escribir algo más que el número (porcentaje, diferencia).
const GraficaBarras = ({ filas, series, etiqueta }) => {
  const max = Math.max(1, ...filas.flatMap(f => f.valores.map(v => v || 0)));
  return (
    <div>
      {series.length > 1 && (
        <div className="flex flex-wrap gap-4 mb-3">
          {series.map(s => <span key={s.nombre} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />{s.nombre}</span>)}
        </div>
      )}
      <div className="space-y-2">
        {filas.map(f => (
          <div key={f.label} className="grid grid-cols-[minmax(5.5rem,8.5rem)_1fr] gap-3 items-center">
            <span className="text-[11px] font-bold text-slate-700 leading-tight">{f.label}</span>
            <div className="border-l border-slate-300 py-0.5 space-y-[2px]">
              {series.map((s, i) => {
                const v = f.valores[i] || 0;
                return (
                  <div key={s.nombre} className="flex items-center gap-2 group" title={`${f.label} · ${s.nombre}: ${v.toLocaleString('es-MX')}`}>
                    <div className="h-3 rounded-r-[4px] group-hover:opacity-80 transition-opacity" style={{ width: `${(v / max) * 78}%`, minWidth: v > 0 ? 3 : 0, background: s.color }} />
                    <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">{etiqueta ? etiqueta(f, i) : v.toLocaleString('es-MX')}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// Barra 100% apilada para partes de un todo con orden natural (completo → sin asignar).
const BarraApilada = ({ segmentos }) => {
  const total = segmentos.reduce((t, s) => t + s.valor, 0);
  const pct = (v) => total ? Math.round(v / total * 1000) / 10 : 0;
  return (
    <div>
      <div className="flex h-7 w-full gap-[2px] rounded-md overflow-hidden bg-slate-100">
        {segmentos.filter(s => s.valor > 0).map(s => (
          <div key={s.label} title={`${s.label}: ${s.valor.toLocaleString('es-MX')} (${pct(s.valor)}%)`} style={{ flex: s.valor, background: s.color, color: s.texto }} className="flex items-center justify-center text-[10px] font-black hover:opacity-85 transition-opacity">
            {pct(s.valor) >= 9 ? `${pct(s.valor)}%` : ''}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
        {segmentos.map(s => <span key={s.label} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />{s.label}: {s.valor.toLocaleString('es-MX')} ({pct(s.valor)}%)</span>)}
      </div>
    </div>
  );
};

// Columnas pequeñas para ver un indicador corte por corte (small multiples: una escala por
// gráfica, nunca dos ejes). La última columna (el armado actual) va resaltada.
const MiniColumnas = ({ titulo, valores, etiquetas }) => {
  const max = Math.max(1, ...valores.map(v => v || 0));
  return (
    <div className="bg-slate-50 border-2 border-slate-200 rounded-2xl px-4 py-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">{titulo}</p>
      <div className="flex items-end gap-2 h-24 border-b border-slate-300">
        {valores.map((v, i) => {
          const ultimo = i === valores.length - 1;
          return (
            <div key={i} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full" title={`${etiquetas[i]}: ${v === null ? 'sin dato' : v.toLocaleString('es-MX')}`}>
              <span className={`text-[9px] font-black mb-0.5 whitespace-nowrap ${ultimo ? 'text-slate-800' : 'text-slate-500'}`}>{v === null ? '—' : v.toLocaleString('es-MX')}</span>
              {v !== null && <div className="w-full max-w-[2.25rem] rounded-t-[4px]" style={{ height: `${Math.max(2, (v / max) * 72)}%`, background: ultimo ? COLORES_GRAFICA.oxford : COLORES_GRAFICA.gris }} />}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2 mt-1">
        {etiquetas.map((e, i) => <span key={i} className={`flex-1 min-w-0 text-center text-[9px] font-bold truncate ${i === etiquetas.length - 1 ? 'text-slate-800' : 'text-slate-400'}`} title={e}>{e}</span>)}
      </div>
    </div>
  );
};

// Una extraordinaria formada SOLO por manzanas con 0 electores (dadas de alta en cartografía) no
// instala: proyecta 0 casillas ("NO INSTALA"), como las básicas de menos de 100. Se conserva en el
// armado para no perder la asignación y se marca para revisarla.
const extraTieneElectores = (c) => [c?.sede, ...((c && c.alimentadoras) || [])].filter(Boolean)
  .some(m => (parseInt(m.padron) || 0) > 0 || (parseInt(m.lista) || 0) > 0);

// Secciones de menos de 100 que no se proyectan, asignadas a otra sección completa (sus electores
// votan allá; se suman al remanente de la básica de la sección que recibe). `asignaciones`:
// { origenNormalizado: destinoNormalizado }. `remanentes`: { seccionNormalizada: { pad, lis,
// tieneExtra } }. Solo valen las asignaciones cuyo origen realmente no se proyecta, cuyo destino
// existe y sin cadenas (una sección asignada no puede recibir otras); el resto se reporta.
// ===================== Repositorio de manzanas en 0 =====================
// Algunos padrones no traen las manzanas con 0 electores. Para no perderlas del armado, cada distrito
// guarda las manzanas que alguna vez vinieron en 0 (clave normalizada -> "sec|loc|mz|mun|fed|loc|nombre|corte").
// - Si el padrón SÍ trae manzanas en 0, el repositorio se vuelve exactamente esas (las que ya no vienen
//   probablemente se dieron de baja).
// - Si el padrón NO trae ninguna en 0, se conservan las del repositorio (menos las que ahora tienen
//   electores) y se agregan al padrón en 0, marcadas como "del repositorio".
const esManzanaEnCero = (m) => (parseInt(m.padron) || 0) === 0 && (parseInt(m.lista) || 0) === 0;
const ordenarObjeto = (o) => Object.keys(o || {}).sort().reduce((acc, k) => { acc[k] = o[k]; return acc; }, {});
const actualizarRepoCeros = (padron, repo, corte) => {
  const ceros = padron.filter(esManzanaEnCero);
  const nuevo = {};
  if (ceros.length) {
    const limpio = (x) => String(x ?? '').replace(/\|/g, ' ').trim();
    ceros.forEach(m => { nuevo[claveManzana(m)] = [m.seccion, m.localidad, m.manzana, m.municipio, m.federal, m.local, m.nombreLocalidad, corte].map(limpio).join('|'); });
  } else {
    const presentes = new Set(padron.map(claveManzana));
    Object.entries(repo || {}).forEach(([k, v]) => { if (!presentes.has(k)) nuevo[k] = v; });
  }
  return ordenarObjeto(nuevo);
};
const filaDesdeRepoCeros = (k, v) => {
  const [s, l, mz, mun, fed, loc, nom, corte] = String(v).split('|');
  return { id: `repo-${k}`, seccion: s, localidad: l, manzana: mz, padron: 0, lista: 0, nombreLocalidad: nom || '', federal: fed || 'N/A', local: loc || 'N/A', municipio: mun || 'N/A', delRepositorio: true, cortRepositorio: corte || '' };
};
// Manzana del armado que no viene en el padrón cargado: se conserva en 0 en vez de borrarla.
const manzanaFaltante = (s, l, m) => ({ id: `faltante-${normalizarClave(s)}-${normalizarClave(l)}-${normalizarClave(m)}`, seccion: String(s), localidad: String(l), manzana: String(m), padron: 0, lista: 0, faltante: true });

const resolverAsignacionesMenos100 = (asignaciones, remanentes) => {
  const asignadaA = {}, recibeDe = {}, invalidas = [];
  Object.entries(asignaciones || {}).forEach(([o, d]) => {
    const r = remanentes[o];
    let motivo = '';
    const so = String(o).padStart(4, '0'), sd = String(d).padStart(4, '0');
    if (!r) motivo = `la sección ${so} ya no viene en el padrón que cargaste`;
    else if (!remanentes[d]) motivo = `la sección ${sd} ya no viene en el padrón que cargaste`;
    else if (o === d) motivo = 'estaba asignada a sí misma';
    else if (asignaciones[d]) motivo = `la ${sd} también está mandada a otra sección, y no se pueden encadenar`;
    else if (r.tieneExtra && r.pad === 0 && r.lis === 0) motivo = `a la ${so} se le armó una extraordinaria con todos sus electores, así que su básica quedó vacía y ya no hay nada que mandar a la ${sd}`;
    else if (r.tieneExtra) motivo = `a la ${so} se le armó una extraordinaria; con eso su básica ya se instala aunque tenga menos de 100, y ya no hace falta mandarla a la ${sd}`;
    else if (r.pad === 0 && r.lis === 0) motivo = `la básica de la ${so} ya no tiene electores, así que no hay nada que mandar a la ${sd}`;
    else if (!((r.pad > 0 && r.pad < 100) || (r.lis > 0 && r.lis < 100))) motivo = `la básica de la ${so} ya llegó a 100 electores o más, así que ya se instala sola`;
    if (motivo) { invalidas.push({ origen: o, destino: d, motivo }); return; }
    asignadaA[o] = d;
    (recibeDe[d] = recibeDe[d] || []).push(o);
  });
  return { asignadaA, recibeDe, invalidas };
};

export default function App() {
  const [view, setView] = useState('welcome'); 
  const [user, setUser] = useState(null); 
  const [syncStatus, setSyncStatus] = useState('idle'); 
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  
  // padronCargado = el Excel tal cual; rawElectoralData = padrón efectivo (con las manzanas en 0 del
  // repositorio cuando el padrón no las trae).
  const [padronCargado, setPadronCargado] = useState([]);
  const [repoCeros, setRepoCeros] = useState({});
  const rawElectoralData = useMemo(() => {
    if (!padronCargado.length || padronCargado.some(esManzanaEnCero)) return padronCargado;
    const presentes = new Set(padronCargado.map(claveManzana));
    const delRepo = Object.entries(repoCeros).filter(([k]) => !presentes.has(k)).map(([k, v]) => filaDesdeRepoCeros(k, v));
    return delRepo.length ? [...padronCargado, ...delRepo] : padronCargado;
  }, [padronCargado, repoCeros]);
  const manzanasDelRepositorio = useMemo(() => rawElectoralData.filter(m => m.delRepositorio), [rawElectoralData]);
  const [isXlsxLibLoading, setIsXlsxLibLoading] = useState(true);
  const [isPdfLibLoading, setIsPdfLibLoading] = useState(true);
  const [catalogoLocalidades, setCatalogoLocalidades] = useState({});
  
  // Antes era un useRef: al volverse true dentro del listener de Firestore no disparaba un
  // nuevo render, así que si el guardado a la nube corría ANTES de que el ref cambiara (carrera
  // muy común al recargar con datos ya en localStorage), se saltaba el guardado y nunca se
  // reintentaba hasta la siguiente edición manual del usuario. Con useState sí dispara el efecto.
  const [isInitialLoadFinished, setIsInitialLoadFinished] = useState(false);
  const lastSavedJson = useRef("");
  const isLocalActionActive = useRef(false);
  const unlockTimerRef = useRef(null);
  const saveGenerationRef = useRef(0);
  // Cola de guardado a la nube: nunca hay dos setDoc en vuelo al mismo tiempo. Si llega una
  // edición mientras ya hay un guardado viajando (p. ej. con mala señal), solo se deja la más
  // reciente en pendingSaveRef — en cuanto termine el guardado en curso, se manda esa, nunca al
  // revés (evita que un guardado viejo y lento llegue después y borre confirmaciones nuevas).
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(null);

  const [distritoInfo, setDistritoInfo] = useState({ numero: "", estado: "MÉXICO" });
  const [casillasGlobales, setCasillasGlobales] = useState([]); 
  const [searchQuery, setSearchQuery] = useState("");
  // Polígonos Guardados: por default aparecen colapsados como listado; el polígono que se
  // acaba de crear/modificar en la Mesa de Armado se expande solo (y los demás se colapsan),
  // para que "mientras se arma" se vea el detalle y luego quede como lista desplegable.
  const [casillasExpandidas, setCasillasExpandidas] = useState(new Set());
  const toggleCasillaExpandida = (uid) => setCasillasExpandidas(prev => {
      const key = String(uid);
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
  });
  const [dashboardData, setDashboardData] = useState({ loading: false, cloud: [] });

  const [form, setForm] = useState({
    seccionOrigen: "", rol: "", localidad: "", manzanasSeleccionadas: [], tipoElegido: "E1", casillaUidDestino: ""
  });
  
  const [modalConfig, setModalConfig] = useState({ isOpen: false, message: '', onConfirm: null });
  const [modalEspecialConfig, setModalEspecialConfig] = useState({ isOpen: false });
  const [especialPorBorrar, setEspecialPorBorrar] = useState(null); // uid en confirmación
  const [modalSiguientePaso, setModalSiguientePaso] = useState(false);
  const [especialForm, setEspecialForm] = useState({ seccion: "", tipo: "S1" });

  const [equipConfig, setEquipConfig] = useState(DEFAULT_EQUIP_CONFIG);
  const [mamparasPorCasilla, setMamparasPorCasilla] = useState({});
  const [busquedaAsignacion, setBusquedaAsignacion] = useState('');
  const [seleccionAsignacion, setSeleccionAsignacion] = useState([]);

  const [equipTab, setEquipTab] = useState('config'); // 'config' | 'paquetes' | 'asignacion' | 'volumen'
  const [configEquipoBloqueada, setConfigEquipoBloqueada] = useState(true);
  // Candado de precios de renta: siempre inicia bloqueado/oculto (no se persiste), por seguridad
  // — cada vez que se abre la app hay que dar click para volver a mostrar los precios.
  const [preciosRentaDesbloqueado, setPreciosRentaDesbloqueado] = useState(false);

  const [seccionesExpandidas, setSeccionesExpandidas] = useState({});
  const toggleSeccion = (seccion) => setSeccionesExpandidas(prev => ({ ...prev, [seccion]: !prev[seccion] }));
  const [proyeccionTab, setProyeccionTab] = useState('listado'); // 'listado' | 'resumen' | 'folios' | 'ubicacion'
  const [busquedaProyeccion, setBusquedaProyeccion] = useState('');
  const [filtroAlerta, setFiltroAlerta] = useState(null); // null | 'variacion' | 'menos100'
  const [fechaCorte, setFechaCorte] = useState("");
  const [cabeceraDistrital, setCabeceraDistrital] = useState("");
  // Versiones guardadas del armado de extraordinarias (junio, julio, agosto…) para comparar
  // cortes entre sí o contra el armado actual. Viven en una subcolección aparte del documento
  // del distrito, así no crecen el documento principal ni viajan en cada autoguardado.
  const [versionesExtra, setVersionesExtra] = useState([]);
  const [modalGuardarVersion, setModalGuardarVersion] = useState({ isOpen: false, nombre: '', guardando: false });
  const [compVersionA, setCompVersionA] = useState('');
  const [compVersionB, setCompVersionB] = useState('actual');
  const [vistaVersiones, setVistaVersiones] = useState('comparar'); // 'comparar' | 'historial' | 'ficha'
  const [fichaVersionId, setFichaVersionId] = useState('actual');
  const [filtroDetalleVersiones, setFiltroDetalleVersiones] = useState('relevantes'); // 'relevantes' | 'cambios' | 'todas'
  const [soloCambiosHistorial, setSoloCambiosHistorial] = useState(true);
  const [tablaHistorialAbierta, setTablaHistorialAbierta] = useState(false);
  const [modalCorteAnterior, setModalCorteAnterior] = useState({ isOpen: false });
  const [comparacionAnterior, setComparacionAnterior] = useState(null);
  const [comparandoPadron, setComparandoPadron] = useState(false);
  const [archivosComparacionLibre, setArchivosComparacionLibre] = useState({ anterior: null, actual: null });
  const [detalleConflictosAbierto, setDetalleConflictosAbierto] = useState(false);
  const conflictosDiseno = useMemo(() => {
    const desaparecidas = [];
    casillasGlobales.forEach(c => {
      if (String(c.tipo).toUpperCase().startsWith('S')) return;
      if (c.sede?.faltante) desaparecidas.push({ uid: c.uid, tipo: c.tipo, rol: 'SEDE', seccion: c.sede.seccion, localidad: c.sede.localidad, manzana: c.sede.manzana });
      (c.alimentadoras || []).forEach(a => { if (a.faltante) desaparecidas.push({ uid: c.uid, tipo: c.tipo, rol: 'MZ INTEGRANTE', seccion: a.seccion, localidad: a.localidad, manzana: a.manzana }); });
    });
    return { desaparecidas, desactualizadas: [], total: desaparecidas.length };
  }, [casillasGlobales]);
  const [importJsonAvisos, setImportJsonAvisos] = useState(null);

  const [domicilios, setDomicilios] = useState({});
  const [ubicacionCasillas, setUbicacionCasillas] = useState({});
  // Manzana sede de la básica, por sección — solo aplica a secciones que ya tienen una
  // extraordinaria armada (ahí es donde "cuál manzana queda como básica" deja de ser obvio).
  // { [seccion]: claveManzana(m) }. Sin entrada = se usa la primera manzana sobrante por default.
  const [basicaSedePorSeccion, setBasicaSedePorSeccion] = useState({});
  const [extraordinariasTab, setExtraordinariasTab] = useState('poligonos'); // 'poligonos' | 'basica' | 'ceros'
  const [basicaExpandida, setBasicaExpandida] = useState(() => new Set()); // secciones con el detalle de su básica abierto
  const [busquedaCeros, setBusquedaCeros] = useState('');
  const [filtroCeros, setFiltroCeros] = useState('todas'); // 'todas' | 'conExtra' | 'sinExtra'
  const [busquedaBasicaSede, setBusquedaBasicaSede] = useState('');
  const [ocultarBasicaConfirmadas, setOcultarBasicaConfirmadas] = useState(false);
  // Selección todavía no confirmada por sección (el <select> se puede mover libremente sin que
  // eso ya cuente como confirmado; solo "Confirmar" escribe en basicaSedePorSeccion).
  const [seleccionBasicaTemp, setSeleccionBasicaTemp] = useState({});
  const [seccionesUbicacionExpandidas, setSeccionesUbicacionExpandidas] = useState({});
  const [seleccionUbicacion, setSeleccionUbicacion] = useState([]);
  const [modalUbicacionConfig, setModalUbicacionConfig] = useState({ isOpen: false });
  const [busquedaUbicacion, setBusquedaUbicacion] = useState('');
  const [reporteDiferenciaProyeccion, setReporteDiferenciaProyeccion] = useState(null);
  // Solo se guardan los datos crudos del archivo 2023-2024 cargado (conteo por tipo de casilla y
  // secciones); el comparativo completo (conteoActual, diffs, secciones nuevas/desaparecidas) se
  // recalcula en vivo contra la proyección actual vía un useMemo más abajo, para que si mañana
  // cambia un corte de padrón el comparativo se actualice solo, sin tener que volver a cargar el
  // archivo del SUC.
  const [comparativo2024Base, setComparativo2024Base] = useState(null);
  // Base 2024: el Listado de Ubicación de Casillas 2023-2024 completo, guardado aparte en la nube
  // (maquetas/distrito_N/base/listado2024) para no crecer el documento del distrito. Solo cambia
  // cuando se vuelve a cargar con "Actualizar base 2024". { archivo, cargadoEn, totalCasillas,
  // totalSecciones, filas: [{ s, c, d, u, r, t, p }] }
  const [base2024, setBase2024] = useState(null);
  // Check junto a "Proyección Oficial INE": (1) las básicas de menos de 100 que no se instalan salen
  // como 1 casilla normal y (2) padrón y lista se distribuyen proporcionalmente en el mayor número de casillas
  // (padrón o lista). Solo afecta esa descarga.
  // Dos checks independientes de la Proyección Oficial INE (antes era uno solo: proyector_oficialAjustada).
  const leerCheckOficial = (clave) => { try { const v = localStorage.getItem(clave); return v === null ? localStorage.getItem('proyector_oficialAjustada') === '1' : v === '1'; } catch (e) { return false; } };
  const [oficialMenores100, setOficialMenores100] = useState(() => leerCheckOficial('proyector_oficialMenores100'));
  const [oficialProporcional, setOficialProporcional] = useState(() => leerCheckOficial('proyector_oficialProporcional'));
  useEffect(() => { try { localStorage.setItem('proyector_oficialMenores100', oficialMenores100 ? '1' : '0'); } catch (e) {} }, [oficialMenores100]);
  useEffect(() => { try { localStorage.setItem('proyector_oficialProporcional', oficialProporcional ? '1' : '0'); } catch (e) {} }, [oficialProporcional]);
  const [reinicioDesbloqueado, setReinicioDesbloqueado] = useState(false);
  // Secciones de menos de 100 asignadas a otra sección: { origen: destino } con claves de 4 dígitos.
  const [seccionesAsignadas, setSeccionesAsignadas] = useState({});
  const [modalAsignarSeccion, setModalAsignarSeccion] = useState({ isOpen: false, origen: '', destino: '' });
  const [comparativo2024Expandido, setComparativo2024Expandido] = useState(false);
  // Bitácora de cambios de domicilio (manual, botón de completar, Excel masivo, SUC). Se conserva
  // para siempre (nunca se borra sola al salir/entrar) — solo se vacía si el usuario da "Limpieza
  // Total". El único límite es de seguridad técnica: Firestore rechaza documentos de más de 1MB, y
  // este historial comparte ese documento con TODO lo demás del distrito (domicilios, casillas,
  // folios, etc.). HISTORIAL_CAMBIOS_MAX cubre miles de cambios reales de un proceso completo sin
  // arriesgar que se rompa el guardado en la nube de todo el distrito.
  const [historialCambiosDomicilio, setHistorialCambiosDomicilio] = useState([]);
  const HISTORIAL_CAMBIOS_MAX = 800;
  const [ubicacionVistaTab, setUbicacionVistaTab] = useState('listado'); // 'listado' | 'historial'
  const [filtroEstadoUbicacion, setFiltroEstadoUbicacion] = useState('todas'); // 'todas' | 'completo' | 'parcial' | 'sin_asignar'
  const [filtroTipoUbicacion, setFiltroTipoUbicacion] = useState('todos'); // 'todos' | <tipoDomicilio>
  const [seccionesVisiblesUbicacion, setSeccionesVisiblesUbicacion] = useState([]);
  const [limpiezaDomiciliosBloqueada, setLimpiezaDomiciliosBloqueada] = useState(true);
  const [diferenciaProyeccionExpandido, setDiferenciaProyeccionExpandido] = useState(false);
  const [formUbicacionDraft, setFormUbicacionDraft] = useState({
      tipoDomicilio: '', domicilio: '', ubicacion: '', referencia: '', nombrePropietario: ''
  });

  const CATALOGO_TIPO_DOMICILIO = ['ESCUELA', 'PARTICULAR', 'OFICINA PÚBLICA', 'LUGAR PÚBLICO'];

  const NAV_SECCIONES = [
      { key: 'extraordinary', label: 'Extraordinarias', icon: LayoutGrid },
      { key: 'final', label: 'Proyección', icon: Calculator },
      { key: 'equipamiento', label: 'Equipamiento', icon: Box },
  ];

  useEffect(() => {
      if (modalUbicacionConfig.isOpen) {
          const p = modalUbicacionConfig.prefill;
          setFormUbicacionDraft({
              tipoDomicilio: p?.tipoDomicilio || '', domicilio: p?.domicilio || '', ubicacion: p?.ubicacion || '',
              referencia: p?.referencia || '', nombrePropietario: p?.nombrePropietario || ''
          });
      }
  }, [modalUbicacionConfig]);
  const [folioConfig, setFolioConfig] = useState(DEFAULT_FOLIO_CONFIG);

  const calcularProyeccion = (c) => {
    if (!c || (!c.sede && !String(c.tipo).startsWith('S'))) return { total: 0, totalLista: 0, totalMesasPadron: 0, totalMesasLista: 0, distPadron: [], distLista: [], localidadesInvolucradas: "", variacion: false };
    
    if (String(c.tipo).startsWith('S')) {
      return {
        total: 0, totalLista: 0, totalMesasPadron: 1, totalMesasLista: 1,
        mesasDetallePadron: [String(c.tipo)], mesasDetalleLista: [String(c.tipo)],
        distPadron: [{ nombre: String(c.tipo), valor: 0 }],
        distLista: [{ nombre: String(c.tipo), valor: 0 }],
        localidadesInvolucradas: "CASILLA ESPECIAL", variacion: false
      };
    }

    const totalPadron = (parseInt(c.sede?.padron) || 0) + (c.alimentadoras || []).reduce((s, a) => s + (parseInt(a.padron) || 0), 0);
    const totalLista = (parseInt(c.sede?.lista) || 0) + (c.alimentadoras || []).reduce((s, a) => s + (parseInt(a.lista) || 0), 0);
    
    // Solo manzanas con 0 electores → NO INSTALA (0 casillas), igual que una básica de menos de 100.
    const sinElectores = totalPadron === 0 && totalLista === 0;
    const numCasillasPadron = sinElectores ? 0 : (Math.ceil(totalPadron / BOOTH_LIMIT) || 1);
    const numCasillasLista = sinElectores ? 0 : (Math.ceil(totalLista / BOOTH_LIMIT) || 1);

    const mesasDetallePadron = [];
    for(let i = 0; i < numCasillasPadron; i++) mesasDetallePadron.push(i === 0 ? String(c.tipo) : `${c.tipo}C${i}`);

    const mesasDetalleLista = [];
    for(let i = 0; i < numCasillasLista; i++) mesasDetalleLista.push(i === 0 ? String(c.tipo) : `${c.tipo}C${i}`);

    const distPadron = sinElectores ? [{ nombre: 'NO INSTALA', valor: 0 }] : obtenerDistribucionArray(totalPadron, mesasDetallePadron);
    const distLista = sinElectores ? [{ nombre: 'NO INSTALA', valor: 0 }] : obtenerDistribucionArray(totalLista, mesasDetalleLista);
    if (sinElectores) { mesasDetallePadron.push('NO INSTALA'); mesasDetalleLista.push('NO INSTALA'); }
    
    const todasMzs = [c.sede, ...(c.alimentadoras || [])].filter(Boolean);
    const localidadesMap = new Map();
    todasMzs.forEach(m => {
      const locId = String(m.localidad);
      const nombreLoc = m.nombreLocalidad || catalogoLocalidades[`${Number(m.municipio)}-${Number(m.localidad)}`] || '';
      if (!localidadesMap.has(locId)) localidadesMap.set(locId, nombreLoc ? `${locId} (${nombreLoc})` : locId);
    });
    
    const localidadesArray = Array.from(localidadesMap.values()).sort();
    return {
      total: totalPadron, totalLista, totalMesasPadron: numCasillasPadron, totalMesasLista: numCasillasLista,
      mesasDetallePadron, mesasDetalleLista, distPadron, distLista,
      localidadesInvolucradas: localidadesArray.join(', '),
      localidadesInvolucradasArray: localidadesArray,
      variacion: numCasillasPadron !== numCasillasLista,
      sinElectores,
    };
  };

  const getMzAssignment = (mzId) => {
    for (const c of casillasGlobales) {
      if (c.sede?.id === mzId) return { type: 'sede', label: String(c.tipo) };
      if (c.alimentadoras?.some(a => a.id === mzId)) return { type: 'alimentadora', label: String(c.tipo) };
    }
    return null;
  };

  const loadDistrictFromDashboard = (distNum, targetView = 'extraordinary') => {
    const numStr = normalizarDistrito(distNum) || String(distNum);
    // Se resetea al cambiar de distrito sin pasar por "Salir": evita que el guardado a la nube
    // dispare con el estado "listo" del distrito anterior antes de confirmar el remoto del nuevo.
    lastSavedJson.current = "";
    setIsInitialLoadFinished(false);
    setDistritoInfo({ numero: numStr, estado: "MÉXICO" });
    localStorage.setItem('proyector_last_district', JSON.stringify({ numero: numStr, estado: "MÉXICO" }));
    setCabeceraDistrital(localStorage.getItem(`proyector_cabecera_D${numStr}`) || CABECERAS_DISTRITALES_MEXICO[numStr] || "");
    cargarUbicacionDeDistrito(numStr);
    // El padrón (Excel) nunca se recuerda de una sesión a otra — siempre hay que volver a
    // cargarlo. Solo las configuraciones (diseño, ubicación, equipamiento) persisten.
    setView('upload');
  };

  const parsearManzanasDeArchivo = (arrayBuffer) => {
    const data = new Uint8Array(arrayBuffer);
    const workbook = window.XLSX.read(data, { type: 'array' });
    const json = window.XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });

    let headerRowIndex = -1;
    let isStrict = false;

    for (let i = 0; i < Math.min(15, json.length); i++) {
        const rowStr = json[i].map(c => String(c).trim().toUpperCase()).join('|');
        if (rowStr.includes("PIVOTE")) { headerRowIndex = i; isStrict = true; break; }
    }

    if (!isStrict) {
        for (let i = 0; i < Math.min(15, json.length); i++) {
            const rowStr = json[i].map(c => String(c).trim().toUpperCase()).join('|');
            if (rowStr.includes("PADRON") && rowStr.includes("LISTA")) { headerRowIndex = i; break; }
        }
    }

    if (headerRowIndex === -1) throw new Error("No se detectó el formato oficial.");

    const headers = json[headerRowIndex].map(h => String(h).trim().toUpperCase().replace(/\s+/g, ' ').replace(/\r?\n|\r/g, ' '));

    const idx = isStrict ? { df: 1, dl: 2, mun: 3, sec: 4, loc: 5, mnz: 6, pad: 7, lis: 8, nomLoc: 9 } : {
        df: headers.findIndex(h => h.includes("DISTRITO FEDERAL") || h === "DF" || h === "DTO FED"),
        dl: headers.findIndex(h => h.includes("DISTRITO LOCAL") || h === "DL" || h === "D.L." || h.includes("DTO LOCAL") || h === "DISTRITO ELEC" || (h.includes("DISTRITO") && !h.includes("FEDERAL"))),
        mun: headers.findIndex(h => h.includes("MUNICIPIO")),
        sec: headers.findIndex(h => h.includes("SECCION")),
        loc: headers.findIndex(h => h.includes("LOCALIDAD") && !h.includes("NOMBRE")),
        mnz: headers.findIndex(h => h.includes("MANZANA")),
        pad: headers.findIndex(h => h.includes("PADRON")),
        lis: headers.findIndex(h => h.includes("LISTA")),
        nomLoc: headers.findIndex(h => h.includes("NOMBRE DE LOCALIDAD") || h.includes("NOM LOC"))
    };

    return json.slice(headerRowIndex + 1).map((row, i) => ({
      id: `mz-${i}`, seccion: String(row[idx.sec] || ""), localidad: String(row[idx.loc] || ""),
      manzana: String(row[idx.mnz] || ""), padron: parseInt(row[idx.pad]) || 0, lista: parseInt(row[idx.lis]) || 0,
      nombreLocalidad: idx.nomLoc !== -1 ? String(row[idx.nomLoc] || "") : "",
      federal: idx.df !== -1 ? String(row[idx.df] || "") : "N/A", local: idx.dl !== -1 ? String(row[idx.dl] || "") : "N/A",
      municipio: idx.mun !== -1 ? String(row[idx.mun] || "") : "N/A"
    })).filter(item => item.seccion !== "");
  };

  const handleFileUpload = (e) => {
    const inputElement = e.target;
    const file = inputElement.files[0];
    if (!file) return;

    if (isXlsxLibLoading) {
      setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo.");
      inputElement.value = null;
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = parsearManzanasDeArchivo(event.target.result);
        setPadronCargado(parsed);
        // El padrón en sí NUNCA se guarda en este equipo (siempre hay que volver a subirlo);
        // solo se recuerda qué distrito es, y se re-vincula el diseño ya guardado (Extraordinarias)
        // contra este padrón recién cargado. cargarCasillasLocal reporta qué manzanas de ese
        // diseño ya no existen en el padrón nuevo, que es la única comparación que se puede
        // hacer de forma confiable (el padrón/lista de la versión anterior nunca se guarda).
        try { localStorage.setItem('proyector_last_district', JSON.stringify(distritoInfo)); } catch(err) {}
        const { casillas } = cargarCasillasLocal(distritoInfo.numero, parsed);
        setCasillasGlobales(casillas);
        setDetalleConflictosAbierto(false);

        setErrorMessage(null);
      } catch (err) { setErrorMessage("Error en el formato del Excel o archivo no válido."); }
      finally { inputElement.value = null; }
    };
    reader.readAsArrayBuffer(file);
  };

  // ===================== MÓDULO: UBICACIÓN DE CASILLAS =====================

  // Carga todo lo que se persiste por distrito EXCEPTO el padrón (rawElectoralData): Ubicación de
  // Casillas y la configuración de Equipamiento/Folios. Se usa tanto al entrar desde el
  // dashboard como en la recarga inicial de página.
  const cargarUbicacionDeDistrito = (numStr) => {
      try {
          const d = localStorage.getItem(`proyector_domicilios_D${numStr}`);
          setDomicilios(d ? JSON.parse(d) : {});
      } catch (e) { setDomicilios({}); }
      try {
          const u = localStorage.getItem(`proyector_ubicacionCasillas_D${numStr}`);
          setUbicacionCasillas(u ? JSON.parse(u) : {});
      } catch (e) { setUbicacionCasillas({}); }
      try {
          const e = localStorage.getItem(`proyector_equipConfig_D${numStr}`);
          setEquipConfig(e ? { ...DEFAULT_EQUIP_CONFIG, ...JSON.parse(e) } : DEFAULT_EQUIP_CONFIG);
      } catch (e) { setEquipConfig(DEFAULT_EQUIP_CONFIG); }
      try {
          const m = localStorage.getItem(`proyector_mamparasPorCasilla_D${numStr}`);
          setMamparasPorCasilla(m ? JSON.parse(m) : {});
      } catch (e) { setMamparasPorCasilla({}); }
      try {
          const bs = localStorage.getItem(`proyector_basicaSedePorSeccion_D${numStr}`);
          setBasicaSedePorSeccion(bs ? JSON.parse(bs) : {});
      } catch (e) { setBasicaSedePorSeccion({}); }
      try {
          const sa = localStorage.getItem(`proyector_seccionesAsignadas_D${numStr}`);
          setSeccionesAsignadas(sa ? JSON.parse(sa) : {});
      } catch (e) { setSeccionesAsignadas({}); }
      try {
          const b24 = localStorage.getItem(`proyector_base2024_D${numStr}`);
          setBase2024(b24 ? JSON.parse(b24) : null);
      } catch (e) { setBase2024(null); }
      try {
          const rc = localStorage.getItem(`proyector_repoCeros_D${numStr}`);
          setRepoCeros(rc ? ordenarObjeto(JSON.parse(rc)) : {});
      } catch (e) { setRepoCeros({}); }
      try {
          const f = localStorage.getItem(`proyector_folioConfig_D${numStr}`);
          setFolioConfig(f ? { ...DEFAULT_FOLIO_CONFIG, ...JSON.parse(f) } : DEFAULT_FOLIO_CONFIG);
      } catch (e) { setFolioConfig(DEFAULT_FOLIO_CONFIG); }
      setFechaCorte(localStorage.getItem(`proyector_fechaCorte_D${numStr}`) || "");
      try {
          const r = localStorage.getItem(`proyector_reporteDiferenciaProyeccion_D${numStr}`);
          setReporteDiferenciaProyeccion(r ? JSON.parse(r) : null);
      } catch (e) { setReporteDiferenciaProyeccion(null); }
      try {
          const c24 = localStorage.getItem(`proyector_comparativo2024Base_D${numStr}`);
          setComparativo2024Base(c24 ? JSON.parse(c24) : null);
      } catch (e) { setComparativo2024Base(null); }
      try {
          const h = localStorage.getItem(`proyector_historialCambiosDomicilio_D${numStr}`);
          setHistorialCambiosDomicilio(h ? JSON.parse(h) : []);
      } catch (e) { setHistorialCambiosDomicilio([]); }
  };

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_domicilios_D${distritoInfo.numero}`, JSON.stringify(domicilios)); } catch (e) {}
  }, [domicilios, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_ubicacionCasillas_D${distritoInfo.numero}`, JSON.stringify(ubicacionCasillas)); } catch (e) {}
  }, [ubicacionCasillas, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_equipConfig_D${distritoInfo.numero}`, JSON.stringify(equipConfig)); } catch (e) {}
  }, [equipConfig, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_mamparasPorCasilla_D${distritoInfo.numero}`, JSON.stringify(mamparasPorCasilla)); } catch (e) {}
  }, [mamparasPorCasilla, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_basicaSedePorSeccion_D${distritoInfo.numero}`, JSON.stringify(basicaSedePorSeccion)); } catch (e) {}
  }, [basicaSedePorSeccion, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_seccionesAsignadas_D${distritoInfo.numero}`, JSON.stringify(seccionesAsignadas)); } catch (e) {}
  }, [seccionesAsignadas, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_repoCeros_D${distritoInfo.numero}`, JSON.stringify(repoCeros)); } catch (e) {}
  }, [repoCeros, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero || !base2024) return;
      try { localStorage.setItem(`proyector_base2024_D${distritoInfo.numero}`, JSON.stringify(base2024)); } catch (e) {}
  }, [base2024, distritoInfo.numero]);

  // La Base 2024 vive en su propio documento de la nube y se escucha aparte.
  useEffect(() => {
      if (!isCloudEnabled || !db || !user || !distritoInfo.numero) return;
      const ref = doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`, 'base', 'listado2024');
      const unsub = onSnapshot(ref, (snap) => { if (snap.exists()) setBase2024(snap.data()); }, () => {});
      return () => unsub();
  }, [user, distritoInfo.numero]);

  // Cada padrón que se carga actualiza el repositorio de manzanas en 0 (ver actualizarRepoCeros).
  useEffect(() => {
      if (!padronCargado.length) return;
      const nuevo = actualizarRepoCeros(padronCargado, repoCeros, fechaCorte || '');
      if (JSON.stringify(nuevo) !== JSON.stringify(repoCeros)) setRepoCeros(nuevo);
  }, [padronCargado, repoCeros, fechaCorte]);

  // Cuando cambia el padrón efectivo (p. ej. llegan del repositorio manzanas en 0), el armado se vuelve a
  // enlazar: la manzana que ya existe toma sus datos; la que no viene se conserva en 0 como faltante.
  useEffect(() => {
      if (!rawElectoralData.length) return;
      const idx = new Map(rawElectoralData.map(m => [claveManzana(m), m]));
      let cambio = false;
      const enlazar = (m) => {
          if (!m) return m;
          const nuevo = idx.get(claveManzana(m)) || (m.faltante ? m : manzanaFaltante(m.seccion, m.localidad, m.manzana));
          if (nuevo !== m) cambio = true;
          return nuevo;
      };
      const nuevas = casillasGlobales.map(c => String(c.tipo).toUpperCase().startsWith('S') ? c : { ...c, sede: enlazar(c.sede), alimentadoras: (c.alimentadoras || []).map(enlazar) });
      if (cambio) setCasillasGlobales(nuevas);
  }, [rawElectoralData]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_folioConfig_D${distritoInfo.numero}`, JSON.stringify(folioConfig)); } catch (e) {}
  }, [folioConfig, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_fechaCorte_D${distritoInfo.numero}`, fechaCorte); } catch (e) {}
  }, [fechaCorte, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try {
          if (reporteDiferenciaProyeccion) localStorage.setItem(`proyector_reporteDiferenciaProyeccion_D${distritoInfo.numero}`, JSON.stringify(reporteDiferenciaProyeccion));
          else localStorage.removeItem(`proyector_reporteDiferenciaProyeccion_D${distritoInfo.numero}`);
      } catch (e) {}
  }, [reporteDiferenciaProyeccion, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try {
          if (comparativo2024Base) localStorage.setItem(`proyector_comparativo2024Base_D${distritoInfo.numero}`, JSON.stringify(comparativo2024Base));
          else localStorage.removeItem(`proyector_comparativo2024Base_D${distritoInfo.numero}`);
      } catch (e) {}
  }, [comparativo2024Base, distritoInfo.numero]);

  useEffect(() => {
      if (!distritoInfo.numero) return;
      try { localStorage.setItem(`proyector_historialCambiosDomicilio_D${distritoInfo.numero}`, JSON.stringify(historialCambiosDomicilio)); } catch (e) {}
  }, [historialCambiosDomicilio, distritoInfo.numero]);

  // ===================== PERSISTENCIA LOCAL DEL DISEÑO (EXTRAORDINARIAS) =====================
  // Antes esta configuración sólo se guardaba en Firestore (nube); en Modo Local nunca se
  // persistía y se perdía en cada recarga. Se guarda por refs (sección/localidad/manzana) y se
  // reconstruye contra el padrón vigente, igual que ya se hace con la sincronización en la nube.
  const guardarCasillasLocal = (numero, casillas) => {
      try {
          const refs = casillas.map(c => {
              if (String(c.tipo).startsWith('S')) return { tipo: c.tipo, uid: c.uid, sedeRef: { s: c.sede.seccion } };
              return { tipo: c.tipo, uid: c.uid, sedeRef: { s: c.sede.seccion, l: c.sede.localidad, m: c.sede.manzana }, alimentadorasRefs: (c.alimentadoras || []).map(a => ({ s: a.seccion, l: a.localidad, m: a.manzana })) };
          });
          localStorage.setItem(`proyector_casillas_D${numero}`, JSON.stringify(refs));
      } catch (e) {}
  };

  // Re-vincula el diseño guardado (Extraordinarias) contra un padrón recién cargado, y de paso
  // reporta qué manzanas de ese diseño ya no existen en el padrón nuevo (se descartan igual,
  // pero ahora queda registro de cuáles fueron para poder avisar en "Armado vs Padrón").
  const cargarCasillasLocal = (numero, padron) => {
      const desaparecidas = [];
      try {
          const saved = localStorage.getItem(`proyector_casillas_D${numero}`);
          if (!saved) return { casillas: [], desaparecidas: [] };
          const refs = JSON.parse(saved);
          const norm = (v) => String(v).trim().padStart(4, '0');
          const casillas = refs.map(c => {
              if (String(c.tipo).startsWith('S')) return { uid: c.uid, tipo: c.tipo, sede: { seccion: c.sedeRef.s }, alimentadoras: [] };
              // Si una manzana no viene en este padrón NO se borra: se conserva en 0 (ver manzanaFaltante).
              const sede = padron.find(m => norm(m.seccion) === norm(c.sedeRef.s) && norm(m.localidad) === norm(c.sedeRef.l) && norm(m.manzana) === norm(c.sedeRef.m)) || manzanaFaltante(c.sedeRef.s, c.sedeRef.l, c.sedeRef.m);
              if (sede.faltante) desaparecidas.push({ tipo: c.tipo, rol: 'SEDE', seccion: c.sedeRef.s, localidad: c.sedeRef.l, manzana: c.sedeRef.m });
              const alimentadoras = (c.alimentadorasRefs || []).map(ref => {
                  const mz = padron.find(m => norm(m.seccion) === norm(ref.s) && norm(m.localidad) === norm(ref.l) && norm(m.manzana) === norm(ref.m));
                  if (!mz) desaparecidas.push({ tipo: c.tipo, rol: 'MZ INTEGRANTE', seccion: ref.s, localidad: ref.l, manzana: ref.m });
                  return mz || manzanaFaltante(ref.s, ref.l, ref.m);
              });
              return { uid: c.uid, tipo: c.tipo, sede, alimentadoras };
          }).filter(Boolean);
          return { casillas, desaparecidas };
      } catch (e) { return { casillas: [], desaparecidas: [] }; }
  };

  useEffect(() => {
      // rawElectoralData.length === 0 significa que el padrón de esta sesión todavía no se ha
      // vuelto a cargar (p. ej. justo después de recargar la página, cuando distritoInfo.numero
      // ya se restauró pero casillasGlobales todavía no se re-vincula contra ningún padrón).
      // Sin este guard, ese momento se guardaba como "diseño vacío" y borraba el diseño real.
      if (!distritoInfo.numero || rawElectoralData.length === 0) return;
      guardarCasillasLocal(distritoInfo.numero, casillasGlobales);
  }, [casillasGlobales, distritoInfo.numero, rawElectoralData.length]);

  const parsearUbicacionCasillas = (arrayBuffer) => {
      const data = new Uint8Array(arrayBuffer);
      const workbook = window.XLSX.read(data, { type: 'array' });
      const json = window.XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });

      let headerRowIndex = -1;
      for (let i = 0; i < Math.min(15, json.length); i++) {
          const rowStr = (json[i] || []).map(c => String(c).trim().toUpperCase()).join('|');
          if (rowStr.includes('TIPO CASILLA') && rowStr.includes('DOMICILIO')) { headerRowIndex = i; break; }
      }
      if (headerRowIndex === -1) throw new Error('No se detectó el formato del listado de ubicación de casillas.');

      const headers = (json[headerRowIndex] || []).map(h => String(h || '').trim().toUpperCase());
      const findCol = (...names) => headers.findIndex(h => names.some(n => h === n || h.includes(n)));
      const idx = {
          sec: findCol('SECCIÓN', 'SECCION'),
          casilla: findCol('TIPO CASILLA'),
          domicilio: findCol('DOMICILIO'),
          ubicacion: findCol('UBICACIÓN', 'UBICACION'),
          referencia: findCol('REFERENCIA'),
          tipoDomicilio: findCol('TIPO DOMICILIO'),
          propietario: findCol('NOMBRE PROPIETARIO'),
      };
      if (idx.sec === -1 || idx.casilla === -1) throw new Error('No se detectó el formato del listado de ubicación de casillas.');

      const g = (row, i) => i === -1 ? '' : String(row[i] ?? '').trim();
      return json.slice(headerRowIndex + 1)
          .filter(row => row && g(row, idx.sec) !== '' && String(row[0] ?? '').trim().toUpperCase() !== 'TOTALES')
          .map(row => ({
              seccion: g(row, idx.sec),
              casillaCodigo: normalizarCodigoCasillaINE(g(row, idx.casilla)),
              domicilio: g(row, idx.domicilio),
              ubicacion: g(row, idx.ubicacion),
              referencia: g(row, idx.referencia),
              tipoDomicilio: g(row, idx.tipoDomicilio),
              nombrePropietario: g(row, idx.propietario),
          }));
  };

  // Firma de contenido de un domicilio (o null si la casilla no tenía ninguno) — se usa para
  // detectar si un domicilio REALMENTE cambió antes de registrarlo en la bitácora de cambios,
  // así no se llena de entradas "sin cambio" cuando se reimporta un archivo que coincide con lo
  // que ya había.
  const firmaDomicilioContenido = (d) => d ? [d.domicilio, d.ubicacion, d.referencia, d.tipoDomicilio, d.nombrePropietario].map(v => String(v || '').trim().toUpperCase()).join('||') : '';

  // Si el archivo trae dos filas para la misma sección+casilla (fila corregida sin borrar la
  // original, error de captura, etc.), se queda solo con la ÚLTIMA — mismo criterio que ya
  // ganaba en el bucle de asignación. Deduplicar ANTES de procesar evita que el "domicilio
  // anterior" de la bitácora se contamine con el valor que la propia carga acaba de escribir, y
  // evita inflar por accidente los conteos de Diferencia de Proyección / Comparativo 2023-2024.
  const dedupeFilasPorClave = (filas) => {
      const porClave = new Map();
      filas.forEach(f => { porClave.set(claveCasillaUbicacion(f.seccion, f.casillaCodigo), f); });
      return [...porClave.values()];
  };

  // Agrega entradas a la bitácora de cambios de domicilio (más recientes primero). El recorte a
  // HISTORIAL_CAMBIOS_MAX (protege el tamaño del documento de Firestore) SOLO quita historial
  // viejo, nunca entradas de la carga que se acaba de registrar — así el aviso "se actualizaron X
  // domicilios" siempre coincide con lo que queda visible en "Última Actualización" y su Excel,
  // aunque X sea mayor al máximo (una carga excepcionalmente grande puede dejar el historial
  // temporalmente por encima del tope; el siguiente cambio ya lo vuelve a recortar).
  const registrarCambiosDomicilio = (cambios) => {
      if (!cambios || cambios.length === 0) return;
      const fecha = new Date().toISOString();
      setHistorialCambiosDomicilio(prev => {
          const nuevos = cambios.map(c => ({ id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, fecha, ...c }));
          const espacioParaViejos = Math.max(0, HISTORIAL_CAMBIOS_MAX - nuevos.length);
          return [...nuevos, ...prev.slice(0, espacioParaViejos)];
      });
  };

  // Aviso post-carga con cuántos domicilios cambiaron y en qué secciones/casillas, agrupado por
  // sección para que sea legible incluso con archivos grandes.
  const mostrarResumenCambiosDomicilio = (cambios) => {
      const porSeccion = {};
      cambios.forEach(c => { (porSeccion[c.seccion] = porSeccion[c.seccion] || []).push(c.casilla); });
      const grupos = Object.entries(porSeccion).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
      const maxGrupos = 15;
      const resumen = grupos.slice(0, maxGrupos).map(([sec, casillas]) => `Sección ${sec}: ${casillas.join(', ')}`).join(' · ');
      const extra = grupos.length > maxGrupos ? ` · y ${grupos.length - maxGrupos} sección(es) más` : '';
      setModalConfig({ isOpen: true, message: `Se actualizaron ${cambios.length} domicilio(s). ${resumen}${extra}`, onConfirm: () => {} });
  };

  // Lógica compartida entre los dos botones de importar: dado el archivo ya parseado y
  // deduplicado, arma/actualiza domicilios y asignaciones, registra los cambios en la bitácora, y
  // — solo cuando actualizarReportes es true (el SUC) — recalcula Diferencia de Proyección y la
  // base del Comparativo vs Proceso 2023-2024.
  const procesarImportacionDomicilios = (filas, { origen, actualizarReportes }) => {
      const clavesValidas = new Set(todasLasCasillasEquipamiento.map(c => claveCasillaUbicacion(c.seccion, c.nombre)));
      const domiciliosExistentesPorFirma = new Map(Object.entries(domicilios).map(([id, d]) => [firmaDomicilioContenido(d), id]));

      const nuevosDomicilios = { ...domicilios };
      const nuevasAsignaciones = { ...ubicacionCasillas };
      const cambios = [];

      filas.forEach(f => {
          const clave = claveCasillaUbicacion(f.seccion, f.casillaCodigo);
          if (!clavesValidas.has(clave)) return;

          const antesId = ubicacionCasillas[clave]?.domicilioId;
          const antes = antesId ? domicilios[antesId] : null;

          const firma = firmaDomicilioContenido(f);
          let domicilioId = domiciliosExistentesPorFirma.get(firma);
          if (!domicilioId) {
              domicilioId = `dom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
              nuevosDomicilios[domicilioId] = {
                  tipoDomicilio: f.tipoDomicilio, domicilio: f.domicilio, ubicacion: f.ubicacion, referencia: f.referencia,
                  nombrePropietario: f.nombrePropietario,
              };
              domiciliosExistentesPorFirma.set(firma, domicilioId);
          }
          nuevasAsignaciones[clave] = { domicilioId };

          if (firmaDomicilioContenido(antes) !== firma) {
              const [seccionClave, casillaClave] = clave.split('-');
              cambios.push({ clave, seccion: seccionClave, casilla: casillaClave, origen, antes, despues: nuevosDomicilios[domicilioId] });
          }
      });

      setDomicilios(nuevosDomicilios);
      setUbicacionCasillas(nuevasAsignaciones);
      if (actualizarReportes) {
          setReporteDiferenciaProyeccion(generarReporteDiferenciaProyeccion(filas));
          setComparativo2024Base(generarComparativo2024Base(filas));
      }
      registrarCambiosDomicilio(cambios);
      if (cambios.length > 0) mostrarResumenCambiosDomicilio(cambios);
  };

  // Importar Listado SUC: la carga "oficial" y completa. Se usa con el Listado de Ubicación de
  // Casillas real que emite el sistema del INE (SUC) — sea el del proceso 2023-2024 o, más
  // adelante, el real de este proceso — y de una sola vez asigna/actualiza TODOS los domicilios
  // que coincidan con la proyección actual, recalcula la Diferencia de Proyección y recalcula la
  // base del Comparativo vs Proceso 2023-2024. Es una acción deliberada (se sube el archivo del
  // SUC, no la plantilla propia del día a día), por eso está separada de handleImportarDomicilios.
  const handleImportarListadoSUC = (e) => {
      const inputElement = e.target;
      const file = inputElement.files[0];
      if (!file) return;
      if (isXlsxLibLoading) { setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo."); inputElement.value = null; return; }

      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const filas = dedupeFilasPorClave(parsearUbicacionCasillas(event.target.result));
              procesarImportacionDomicilios(filas, { origen: 'suc', actualizarReportes: true });
              setErrorMessage(null);
          } catch (err) { setErrorMessage(err.message || "El archivo no tiene un formato de ubicación de casillas válido."); }
          finally { inputElement.value = null; }
      };
      reader.readAsArrayBuffer(file);
  };

  // Cargar / actualizar la Base 2024. Asigna los domicilios 2024 a las casillas que coincidan (como
  // "Importar Listado SUC"), pero si alguna casilla ya tiene OTRO domicilio, primero pregunta si se
  // actualizan esas o solo se llenan las vacías.
  const handleCargarBase2024 = (e) => {
      const inputElement = e.target;
      const file = inputElement.files[0];
      if (!file) return;
      if (isXlsxLibLoading) { setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo."); inputElement.value = null; return; }
      const reader = new FileReader();
      reader.onload = (event) => {
          let filas;
          try { filas = dedupeFilasPorClave(parsearUbicacionCasillas(event.target.result)); }
          catch (err) { setErrorMessage(err.message || "El archivo no tiene un formato de ubicación de casillas válido."); inputElement.value = null; return; }
          inputElement.value = null;
          if (!filas.length) { setErrorMessage('El archivo no trae casillas.'); return; }
          const nueva = {
              archivo: file.name, cargadoEn: new Date().toISOString(),
              totalCasillas: filas.length, totalSecciones: new Set(filas.map(f => f4(f.seccion))).size,
              filas: filas.map(f => ({ s: f4(f.seccion), c: f.casillaCodigo, d: f.domicilio, u: f.ubicacion, r: f.referencia, t: f.tipoDomicilio, p: f.nombrePropietario })),
          };
          if (JSON.stringify(nueva).length > 900000) { setErrorMessage('El archivo es demasiado grande para guardarlo como Base 2024.'); return; }

          const clavesValidas = new Set(todasLasCasillasEquipamiento.map(c => claveCasillaUbicacion(c.seccion, c.nombre)));
          const conflictos = filas.filter(f => {
              const clave = claveCasillaUbicacion(f.seccion, f.casillaCodigo);
              if (!clavesValidas.has(clave)) return false;
              const id = ubicacionCasillas[clave]?.domicilioId;
              const actual = id ? domicilios[id] : null;
              return actual && firmaDomicilioContenido(actual) !== firmaDomicilioContenido(f);
          });
          const clavesConflicto = new Set(conflictos.map(f => claveCasillaUbicacion(f.seccion, f.casillaCodigo)));

          const aplicar = (actualizarDistintos) => {
              setBase2024(nueva);
              if (isCloudEnabled && db && user) {
                  setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`, 'base', 'listado2024'), nueva)
                      .catch(() => setErrorMessage('La Base 2024 se cargó en este equipo, pero no se pudo guardar en la nube. Revisa tu conexión y vuelve a cargarla.'));
              }
              setReporteDiferenciaProyeccion(generarReporteDiferenciaProyeccion(filas));
              setComparativo2024Base(generarComparativo2024Base(filas));
              const paraDomicilios = actualizarDistintos ? filas : filas.filter(f => !clavesConflicto.has(claveCasillaUbicacion(f.seccion, f.casillaCodigo)));
              procesarImportacionDomicilios(paraDomicilios, { origen: 'base2024', actualizarReportes: false });
              setErrorMessage(null);
              setSuccessMessage(`Base 2024 guardada: ${nueva.totalCasillas} casillas de ${nueva.totalSecciones} secciones (${file.name}).`);
              setTimeout(() => setSuccessMessage(null), 5000);
          };
          // Se encadenan las preguntas con setTimeout para que el modal anterior ya esté cerrado.
          const paso2 = () => {
              if (!conflictos.length) { aplicar(true); return; }
              const ejemplos = conflictos.slice(0, 8).map(f => `${f4(f.seccion)}-${f.casillaCodigo}`).join(', ');
              setModalConfig({
                  isOpen: true,
                  message: `${conflictos.length} casilla(s) ya tienen un domicilio distinto al de la Base 2024 (${ejemplos}${conflictos.length > 8 ? '…' : ''}). ¿Las actualizo con el domicilio de 2024? Las demás casillas que coincidan se llenan en ambos casos.`,
                  confirmLabel: `Sí, actualizar las ${conflictos.length}`,
                  onConfirm: () => setTimeout(() => aplicar(true), 0),
                  secondaryLabel: 'No, conservar las mías',
                  onSecondary: () => setTimeout(() => aplicar(false), 0),
              });
          };
          if (base2024) {
              setModalConfig({
                  isOpen: true,
                  message: `Ya tienes una Base 2024 guardada ("${base2024.archivo}", cargada el ${new Date(base2024.cargadoEn).toLocaleDateString('es-MX')}). ¿La reemplazo con "${file.name}" (${nueva.totalCasillas} casillas)? El Comparativo vs 2023-2024 y el reporte de secciones que aumentan se recalculan con la nueva.`,
                  confirmLabel: 'Sí, reemplazar',
                  onConfirm: () => setTimeout(paso2, 0),
              });
          } else paso2();
      };
      reader.readAsArrayBuffer(file);
  };

  // Importar Listado (plano): actualiza domicilios (nuevos o ya asignados — si cambiaste dónde se
  // instala una casilla, esto sí lo sobrescribe) a partir de tu propia plantilla del día a día. NO
  // recalcula Diferencia de Proyección ni el Comparativo vs Proceso 2023-2024 — esos reportes solo
  // se tocan con "Importar Listado SUC", para no pisar por accidente el comparativo histórico con
  // una recarga rutinaria.
  const handleImportarDomicilios = (e) => {
      const inputElement = e.target;
      const file = inputElement.files[0];
      if (!file) return;
      if (isXlsxLibLoading) { setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo."); inputElement.value = null; return; }

      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const filas = dedupeFilasPorClave(parsearUbicacionCasillas(event.target.result));
              procesarImportacionDomicilios(filas, { origen: 'excel', actualizarReportes: false });
              setErrorMessage(null);
          } catch (err) { setErrorMessage(err.message || "El archivo no tiene un formato de ubicación de casillas válido."); }
          finally { inputElement.value = null; }
      };
      reader.readAsArrayBuffer(file);
  };

  const asignarDomicilioAClaves = (claves, datosDomicilio) => {
      const domicilioId = `dom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const nuevoDomicilio = {
          tipoDomicilio: datosDomicilio.tipoDomicilio, domicilio: datosDomicilio.domicilio, ubicacion: datosDomicilio.ubicacion,
          referencia: datosDomicilio.referencia, nombrePropietario: datosDomicilio.nombrePropietario,
      };
      const firmaDespues = firmaDomicilioContenido(nuevoDomicilio);
      const cambios = [];
      claves.forEach(clave => {
          const antesId = ubicacionCasillas[clave]?.domicilioId;
          const antes = antesId ? domicilios[antesId] : null;
          if (firmaDomicilioContenido(antes) === firmaDespues) return;
          const [seccionClave, casillaClave] = clave.split('-');
          cambios.push({ clave, seccion: seccionClave, casilla: casillaClave, origen: 'manual', antes, despues: nuevoDomicilio });
      });

      setDomicilios(prev => ({ ...prev, [domicilioId]: nuevoDomicilio }));
      setUbicacionCasillas(prev => {
          const next = { ...prev };
          claves.forEach(clave => { next[clave] = { domicilioId }; });
          return next;
      });
      registrarCambiosDomicilio(cambios);
  };

  const copiarDomicilioDeCasilla = (claveOrigen, clavesDestino) => {
      const asignOrigen = ubicacionCasillas[claveOrigen];
      if (!asignOrigen) return;
      const domicilioOrigen = domicilios[asignOrigen.domicilioId] || null;
      const firmaDespues = firmaDomicilioContenido(domicilioOrigen);
      const cambios = [];
      clavesDestino.forEach(clave => {
          const antesId = ubicacionCasillas[clave]?.domicilioId;
          const antes = antesId ? domicilios[antesId] : null;
          if (firmaDomicilioContenido(antes) === firmaDespues) return;
          const [seccionClave, casillaClave] = clave.split('-');
          cambios.push({ clave, seccion: seccionClave, casilla: casillaClave, origen: 'completar', antes, despues: domicilioOrigen });
      });

      setUbicacionCasillas(prev => {
          const next = { ...prev };
          clavesDestino.forEach(clave => { next[clave] = { ...asignOrigen }; });
          return next;
      });
      registrarCambiosDomicilio(cambios);
  };

  const exportarPlantillaUbicacion = () => {
      if (!window.XLSX) return;
      const headers = ['Distrito Local', 'Municipio', 'Sección', 'Tipo Sección', 'Padrón Electoral', 'Listado Nominal', 'Casilla', 'Tipo Casilla', 'Tipo Domicilio', 'Ubicación', 'Domicilio', 'Referencia', 'Nombre propietario'];
      const rows = [headers];
      const tipoSeccionLabel = { BASICA: 'BÁSICA', EXTRAORDINARIA: 'EXTRAORDINARIA', ESPECIAL: 'ESPECIAL' };
      todasLasCasillasEquipamiento.forEach(c => {
          const clave = claveCasillaUbicacion(c.seccion, c.nombre);
          const asign = ubicacionCasillas[clave];
          const dom = asign ? domicilios[asign.domicilioId] : null;
          const codigoIne = c.nombre === 'B' ? 'B1' : c.nombre;
          const padronVal = datosMesaPorClave.mapaPadron.get(clave);
          const listaVal = datosMesaPorClave.mapaLista.get(clave);
          rows.push([
              distritoInfo.numero, c.municipio || '', f4(c.seccion), tipoSeccionLabel[c.categoria] || '', padronVal ?? '', listaVal ?? '', codigoIne, codigoIne,
              dom?.tipoDomicilio || '', dom?.ubicacion || '', dom?.domicilio || '', dom?.referencia || '', dom?.nombrePropietario || ''
          ]);
      });
      const ws = window.XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = headers.map(h => ({ wch: h.length > 20 ? 34 : 16 }));
      const estiloHeader = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
      for (let c = 0; c < headers.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (ws[addr]) ws[addr].s = estiloHeader; }
      ws['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: headers.length - 1 } }) };
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Ubicación de Casillas');

      if (reporteDiferenciaProyeccion) {
          const headersDif = ['Sección', 'Casillas Instaladas', 'Proyección Sistema (Padrón)', 'Proyección Sistema (Lista)', 'Diferencia (Padrón)', 'Diferencia (Lista)'];
          const rowsDif = [headersDif];
          reporteDiferenciaProyeccion.filas.forEach(r => {
              rowsDif.push([r.seccion, r.real, r.proyectadoPadron, r.proyectadoLista, r.difPadron, r.difLista]);
          });
          rowsDif.push(['TOTAL', reporteDiferenciaProyeccion.totales.real, reporteDiferenciaProyeccion.totales.proyectadoPadron, reporteDiferenciaProyeccion.totales.proyectadoLista, reporteDiferenciaProyeccion.totales.real - reporteDiferenciaProyeccion.totales.proyectadoPadron, reporteDiferenciaProyeccion.totales.real - reporteDiferenciaProyeccion.totales.proyectadoLista]);
          const wsDif = window.XLSX.utils.aoa_to_sheet(rowsDif);
          wsDif['!cols'] = headersDif.map(h => ({ wch: h.length > 20 ? 30 : 16 }));
          const estiloHeaderDif = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
          for (let c = 0; c < headersDif.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsDif[addr]) wsDif[addr].s = estiloHeaderDif; }
          window.XLSX.utils.book_append_sheet(wb, wsDif, 'Diferencia de Proyección');
      }

      if (comparativo2024) {
          const headersComp = ['Tipo de Casilla', 'Proceso 2023-2024', 'Este proceso', 'Diferencia'];
          const c24 = comparativo2024.conteo2024, cAct = comparativo2024.conteoActual, dif = comparativo2024.diffs;
          const rowsComp = [
              headersComp,
              ['Básicas', c24.basicas, cAct.basicas, dif.basicas],
              ['Contiguas', c24.contiguas, cAct.contiguas, dif.contiguas],
              ['Extraordinarias', c24.extraordinarias, cAct.extraordinarias, dif.extraordinarias],
              ['Extraordinarias Contiguas', c24.extraordinariasContiguas, cAct.extraordinariasContiguas, dif.extraordinariasContiguas],
              ['Especiales', c24.especiales, cAct.especiales, dif.especiales],
              [],
              ['Secciones en Proceso 2023-2024', comparativo2024.totalSecciones2024, 'Secciones hoy', comparativo2024.totalSeccionesActual],
              [],
              [`Secciones nuevas (${comparativo2024.seccionesNuevas.length})`, comparativo2024.seccionesNuevas.join(', ')],
              [`Secciones desaparecidas (${comparativo2024.seccionesDesaparecidas.length})`, comparativo2024.seccionesDesaparecidas.join(', ')],
          ];
          const wsComp = window.XLSX.utils.aoa_to_sheet(rowsComp);
          wsComp['!cols'] = [{ wch: 30 }, { wch: 20 }, { wch: 16 }, { wch: 12 }];
          const estiloHeaderComp = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
          for (let c = 0; c < headersComp.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsComp[addr]) wsComp[addr].s = estiloHeaderComp; }
          window.XLSX.utils.book_append_sheet(wb, wsComp, 'Comparativo 2023-2024');
      }

      if (historialCambiosDomicilio.length > 0) {
          const origenLabelExport = { manual: 'Manual', completar: 'Completar', excel: 'Excel', suc: 'SUC', base2024: 'Base 2024' };
          const headersHist = ['Sección', 'Casilla', 'Fecha y Hora', 'Origen', 'Domicilio Anterior', 'Ubicación Anterior', 'Referencia Anterior', 'Tipo Domicilio Anterior', 'Propietario Anterior', 'Domicilio Nuevo', 'Ubicación Nueva', 'Referencia Nueva', 'Tipo Domicilio Nuevo', 'Propietario Nuevo'];
          const rowsHist = [headersHist, ...historialCambiosDomicilio.map(c => [
              c.seccion, c.casilla, new Date(c.fecha).toLocaleString('es-MX'), origenLabelExport[c.origen] || c.origen,
              c.antes?.domicilio || '', c.antes?.ubicacion || '', c.antes?.referencia || '', c.antes?.tipoDomicilio || '', c.antes?.nombrePropietario || '',
              c.despues?.domicilio || '', c.despues?.ubicacion || '', c.despues?.referencia || '', c.despues?.tipoDomicilio || '', c.despues?.nombrePropietario || '',
          ])];
          const wsHist = window.XLSX.utils.aoa_to_sheet(rowsHist);
          wsHist['!cols'] = headersHist.map(h => ({ wch: h.length > 18 ? 26 : 16 }));
          const estiloHeaderHist = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
          for (let c = 0; c < headersHist.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsHist[addr]) wsHist[addr].s = estiloHeaderHist; }
          wsHist['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rowsHist.length - 1, c: headersHist.length - 1 } }) };
          window.XLSX.utils.book_append_sheet(wb, wsHist, 'Última Actualización');
      }

      window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Plantilla_Ubicacion_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  // Plantilla vacía en el formato que el sistema espera para cargar el padrón de un distrito
  // (a nivel manzana): PIVOTE, DISTRITO FEDERAL, DISTRITO LOCAL, MUNICIPIO, SECCION, LOCALIDAD,
  // MANZANA, PADRON, LISTA, NOMBRE DE LOCALIDAD. No requiere un distrito cargado.
  const exportarPlantillaPadron = () => {
      if (!window.XLSX) return;
      const headers = ['PIVOTE', 'DISTRITO FEDERAL', 'DISTRITO LOCAL', 'MUNICIPIO', 'SECCION', 'LOCALIDAD', 'MANZANA', 'PADRON', 'LISTA', 'NOMBRE DE LOCALIDAD'];
      // PIVOTE = MUNICIPIO & SECCION & LOCALIDAD (verificado contra un padrón real). Se deja la
      // fórmula ya escrita en las primeras 10 filas para que solo se arrastre hacia abajo.
      const filasConFormula = 10;
      const rows = [headers];
      for (let i = 0; i < filasConFormula; i++) {
          const fila = i + 2; // fila de Excel (la 1 es el encabezado)
          rows.push([{ t: 'str', f: `D${fila}&E${fila}&F${fila}` }, '', '', '', '', '', '', '', '', '']);
      }
      const ws = window.XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = headers.map(h => ({ wch: Math.max(12, Math.min(h.length + 4, 22)) }));
      const estiloHeader = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
      for (let c = 0; c < headers.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (ws[addr]) ws[addr].s = estiloHeader; }
      ws['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filasConFormula, c: headers.length - 1 } }) };
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Padrón');
      window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Plantilla_Padron_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const compararPadrones = (anterior, actual) => {
    const mapAnterior = new Map(anterior.map(m => [claveManzana(m), m]));
    const mapActual = new Map(actual.map(m => [claveManzana(m), m]));

    const manzanasNuevas = actual.filter(m => !mapAnterior.has(claveManzana(m)));
    const manzanasDesaparecidas = anterior.filter(m => !mapActual.has(claveManzana(m)));
    const manzanasCambiadas = actual.filter(m => {
        const prev = mapAnterior.get(claveManzana(m));
        return prev && ((parseInt(prev.padron) || 0) !== (parseInt(m.padron) || 0) || (parseInt(prev.lista) || 0) !== (parseInt(m.lista) || 0));
    }).map(m => {
        const prev = mapAnterior.get(claveManzana(m));
        return { ...m, padronAnterior: prev.padron, listaAnterior: prev.lista };
    });

    const locsAnterior = new Map(); anterior.forEach(m => { const k = claveLocalidad(m); if (!locsAnterior.has(k)) locsAnterior.set(k, m); });
    const locsActual = new Map(); actual.forEach(m => { const k = claveLocalidad(m); if (!locsActual.has(k)) locsActual.set(k, m); });
    const localidadesNuevas = [...locsActual.entries()].filter(([k]) => !locsAnterior.has(k)).map(([, m]) => m);
    const localidadesDesaparecidas = [...locsAnterior.entries()].filter(([k]) => !locsActual.has(k)).map(([, m]) => m);

    const secAnterior = new Set(anterior.map(m => normalizarClave(m.seccion)));
    const secActual = new Set(actual.map(m => normalizarClave(m.seccion)));
    const seccionesNuevas = [...secActual].filter(s => !secAnterior.has(s)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const seccionesDesaparecidas = [...secAnterior].filter(s => !secActual.has(s)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    // Totales y deltas de Padrón/Lista: distrital y por sección
    const totalesDistrito = { padronAnterior: 0, listaAnterior: 0, padronActual: 0, listaActual: 0 };
    const porSeccion = new Map();
    const getSec = (s) => {
        if (!porSeccion.has(s)) porSeccion.set(s, { seccion: s, padronAnterior: 0, listaAnterior: 0, padronActual: 0, listaActual: 0 });
        return porSeccion.get(s);
    };
    anterior.forEach(m => {
        const p = parseInt(m.padron) || 0; const l = parseInt(m.lista) || 0;
        totalesDistrito.padronAnterior += p; totalesDistrito.listaAnterior += l;
        const e = getSec(normalizarClave(m.seccion)); e.padronAnterior += p; e.listaAnterior += l;
    });
    actual.forEach(m => {
        const p = parseInt(m.padron) || 0; const l = parseInt(m.lista) || 0;
        totalesDistrito.padronActual += p; totalesDistrito.listaActual += l;
        const e = getSec(normalizarClave(m.seccion)); e.padronActual += p; e.listaActual += l;
    });
    totalesDistrito.deltaPadron = totalesDistrito.padronActual - totalesDistrito.padronAnterior;
    totalesDistrito.deltaLista = totalesDistrito.listaActual - totalesDistrito.listaAnterior;
    const deltaPorSeccion = [...porSeccion.values()]
        .map(e => ({ ...e, deltaPadron: e.padronActual - e.padronAnterior, deltaLista: e.listaActual - e.listaAnterior }))
        .sort((a, b) => a.seccion.localeCompare(b.seccion, undefined, { numeric: true }));

    return { manzanasNuevas, manzanasDesaparecidas, manzanasCambiadas, localidadesNuevas, localidadesDesaparecidas, seccionesNuevas, seccionesDesaparecidas, totalesDistrito, deltaPorSeccion };
  };

  const handleCompararPadronAnterior = (e) => {
    const inputElement = e.target;
    const file = inputElement.files[0];
    if (!file) return;

    if (isXlsxLibLoading) {
      setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo.");
      inputElement.value = null;
      return;
    }

    setComparandoPadron(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const anterior = parsearManzanasDeArchivo(event.target.result);
        setComparacionAnterior(compararPadrones(anterior, rawElectoralData));
        setErrorMessage(null);
      } catch (err) { setErrorMessage("El archivo de comparación no tiene un formato válido."); }
      finally { inputElement.value = null; setComparandoPadron(false); }
    };
    reader.readAsArrayBuffer(file);
  };

  // Comparación "libre": permite comparar dos padrones directamente desde la primera
  // pantalla (antes de cargar el padrón principal del distrito), sin depender de que ya
  // haya un rawElectoralData cargado — cada archivo se parsea de forma independiente.
  const handleArchivoComparacionLibre = (tipo, e) => {
    const file = e.target.files[0];
    if (!file) return;
    setArchivosComparacionLibre(prev => ({ ...prev, [tipo]: file }));
    e.target.value = null;
  };

  const ejecutarComparacionLibre = () => {
    if (!archivosComparacionLibre.anterior || !archivosComparacionLibre.actual) return;
    if (isXlsxLibLoading) { setErrorMessage("La librería de Excel aún está cargando. Intenta de nuevo."); return; }

    setComparandoPadron(true);
    Promise.all([archivosComparacionLibre.anterior.arrayBuffer(), archivosComparacionLibre.actual.arrayBuffer()])
      .then(([bufAnterior, bufActual]) => {
        const anterior = parsearManzanasDeArchivo(bufAnterior);
        const actual = parsearManzanasDeArchivo(bufActual);
        setComparacionAnterior(compararPadrones(anterior, actual));
        setErrorMessage(null);
      })
      .catch(() => setErrorMessage("Alguno de los dos archivos no tiene un formato válido."))
      .finally(() => setComparandoPadron(false));
  };

  const exportarReporteComparacionPadron = () => {
    if (!window.XLSX || !comparacionAnterior) return;
    const c = comparacionAnterior;
    const wb = window.XLSX.utils.book_new();

    const estiloHeaderComp = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' } };
    const aplicarEstiloHoja = (ws, numCols, numRows, colorFilas) => {
        for (let cc = 0; cc < numCols; cc++) {
            const addr = window.XLSX.utils.encode_cell({ r: 0, c: cc });
            if (ws[addr]) ws[addr].s = estiloHeaderComp;
        }
        if (colorFilas) {
            for (let r = 1; r < numRows; r++) {
                for (let cc = 0; cc < numCols; cc++) {
                    const addr = window.XLSX.utils.encode_cell({ r, c: cc });
                    if (ws[addr]) ws[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: colorFilas } }, alignment: { horizontal: 'center' } };
                }
            }
        }
        ws['!cols'] = Array(numCols).fill({ wch: 16 });
    };

    const wsResumenData = [
        ['REPORTE DE COMPARACIÓN DE PADRÓN', ''],
        [`Distrito ${f4(distritoInfo.numero)}`, ''],
        [],
        ['Secciones nuevas', c.seccionesNuevas.length],
        ['Secciones desaparecidas', c.seccionesDesaparecidas.length],
        ['Localidades nuevas', c.localidadesNuevas.length],
        ['Localidades desaparecidas', c.localidadesDesaparecidas.length],
        ['Manzanas nuevas', c.manzanasNuevas.length],
        ['Manzanas desaparecidas', c.manzanasDesaparecidas.length],
        ['Manzanas con padrón/lista distinto', c.manzanasCambiadas.length],
        [],
        ['Padrón Electoral (corte anterior)', c.totalesDistrito.padronAnterior],
        ['Padrón Electoral (corte actual)', c.totalesDistrito.padronActual],
        ['Δ Padrón Electoral', c.totalesDistrito.deltaPadron],
        ['Lista Nominal (corte anterior)', c.totalesDistrito.listaAnterior],
        ['Lista Nominal (corte actual)', c.totalesDistrito.listaActual],
        ['Δ Lista Nominal', c.totalesDistrito.deltaLista],
    ];
    const wsResumen = window.XLSX.utils.aoa_to_sheet(wsResumenData);
    wsResumen['!cols'] = [{ wch: 34 }, { wch: 14 }];
    if (wsResumen['A1']) wsResumen['A1'].s = { font: { bold: true, sz: 14 } };
    window.XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

    const hojaSecciones = [['Sección', 'Estado'],
        ...c.seccionesNuevas.map(s => [f4(s), 'NUEVA']),
        ...c.seccionesDesaparecidas.map(s => [f4(s), 'DESAPARECIÓ'])];
    const wsSec = window.XLSX.utils.aoa_to_sheet(hojaSecciones);
    aplicarEstiloHoja(wsSec, 2, hojaSecciones.length, null);
    for (let r = 1; r < hojaSecciones.length; r++) {
        const esNueva = hojaSecciones[r][1] === 'NUEVA';
        const addr = window.XLSX.utils.encode_cell({ r, c: 1 });
        if (wsSec[addr]) wsSec[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: esNueva ? 'C6EFCE' : 'FFC7CE' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    }
    window.XLSX.utils.book_append_sheet(wb, wsSec, 'Secciones');

    const hojaDeltaSec = [['Sección', 'Padrón Anterior', 'Padrón Actual', 'Δ Padrón', 'Lista Anterior', 'Lista Actual', 'Δ Lista'],
        ...c.deltaPorSeccion.map(e => [f4(e.seccion), e.padronAnterior, e.padronActual, e.deltaPadron, e.listaAnterior, e.listaActual, e.deltaLista]),
        ['TOTAL DISTRITO', c.totalesDistrito.padronAnterior, c.totalesDistrito.padronActual, c.totalesDistrito.deltaPadron, c.totalesDistrito.listaAnterior, c.totalesDistrito.listaActual, c.totalesDistrito.deltaLista]];
    const wsDeltaSec = window.XLSX.utils.aoa_to_sheet(hojaDeltaSec);
    wsDeltaSec['!cols'] = [{ wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 12 }];
    for (let cc = 0; cc < 7; cc++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c: cc }); if (wsDeltaSec[addr]) wsDeltaSec[addr].s = estiloHeaderComp; }
    for (let r = 1; r < hojaDeltaSec.length; r++) {
        const esTotal = r === hojaDeltaSec.length - 1;
        for (let cc = 0; cc < 7; cc++) {
            const addr = window.XLSX.utils.encode_cell({ r, c: cc });
            if (!wsDeltaSec[addr]) continue;
            if (esTotal) { wsDeltaSec[addr].s = { font: { bold: true }, fill: { patternType: 'solid', fgColor: { rgb: 'DDD4CE' } }, alignment: { horizontal: 'center' } }; continue; }
            if (cc === 3 || cc === 6) {
                const val = wsDeltaSec[addr].v;
                const color = val > 0 ? 'C6EFCE' : val < 0 ? 'FFC7CE' : null;
                wsDeltaSec[addr].s = { font: { bold: true }, alignment: { horizontal: 'center' }, ...(color ? { fill: { patternType: 'solid', fgColor: { rgb: color } } } : {}) };
            } else {
                wsDeltaSec[addr].s = { alignment: { horizontal: 'center' } };
            }
        }
    }
    window.XLSX.utils.book_append_sheet(wb, wsDeltaSec, 'Padrón-Lista por Sección');

    const hojaLocalidades = [['Sección', 'Localidad', 'Nombre Localidad', 'Estado'],
        ...c.localidadesNuevas.map(m => [f4(m.seccion), f4(m.localidad), m.nombreLocalidad, 'NUEVA']),
        ...c.localidadesDesaparecidas.map(m => [f4(m.seccion), f4(m.localidad), m.nombreLocalidad, 'DESAPARECIÓ'])];
    const wsLoc = window.XLSX.utils.aoa_to_sheet(hojaLocalidades);
    wsLoc['!cols'] = [{ wch: 11 }, { wch: 11 }, { wch: 28 }, { wch: 14 }];
    for (let cc = 0; cc < 4; cc++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c: cc }); if (wsLoc[addr]) wsLoc[addr].s = estiloHeaderComp; }
    for (let r = 1; r < hojaLocalidades.length; r++) {
        const esNueva = hojaLocalidades[r][3] === 'NUEVA';
        const addr = window.XLSX.utils.encode_cell({ r, c: 3 });
        if (wsLoc[addr]) wsLoc[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: esNueva ? 'C6EFCE' : 'FFC7CE' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    }
    window.XLSX.utils.book_append_sheet(wb, wsLoc, 'Localidades');

    const filaManzana = (seccion, localidad, manzana, padronAnterior, padronActual, listaAnterior, listaActual, estado) => [
        f4(seccion), f4(localidad), f4(manzana),
        padronAnterior, padronActual, padronActual - padronAnterior,
        listaAnterior, listaActual, listaActual - listaAnterior,
        estado
    ];
    const hojaManzanas = [['Sección', 'Localidad', 'Manzana', 'Padrón Anterior', 'Padrón Actual', 'Δ Padrón', 'Lista Anterior', 'Lista Actual', 'Δ Lista', 'Estado'],
        ...c.manzanasNuevas.map(m => filaManzana(m.seccion, m.localidad, m.manzana, 0, parseInt(m.padron) || 0, 0, parseInt(m.lista) || 0, 'NUEVA')),
        ...c.manzanasDesaparecidas.map(m => filaManzana(m.seccion, m.localidad, m.manzana, parseInt(m.padron) || 0, 0, parseInt(m.lista) || 0, 0, 'DESAPARECIÓ')),
        ...c.manzanasCambiadas.map(m => filaManzana(m.seccion, m.localidad, m.manzana, parseInt(m.padronAnterior) || 0, parseInt(m.padron) || 0, parseInt(m.listaAnterior) || 0, parseInt(m.lista) || 0, 'CAMBIÓ PADRÓN/LISTA'))];
    const wsMz = window.XLSX.utils.aoa_to_sheet(hojaManzanas);
    wsMz['!cols'] = [{ wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 20 }];
    for (let cc = 0; cc < 10; cc++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c: cc }); if (wsMz[addr]) wsMz[addr].s = estiloHeaderComp; }
    for (let r = 1; r < hojaManzanas.length; r++) {
        const estado = hojaManzanas[r][9];
        const color = estado === 'NUEVA' ? 'C6EFCE' : estado === 'DESAPARECIÓ' ? 'FFC7CE' : 'FFEB9C';
        for (let cc = 0; cc < 10; cc++) {
            const addr = window.XLSX.utils.encode_cell({ r, c: cc });
            if (wsMz[addr]) wsMz[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: color } }, font: cc === 9 ? { bold: true } : {}, alignment: { horizontal: 'center' } };
        }
    }
    window.XLSX.utils.book_append_sheet(wb, wsMz, 'Manzanas');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Comparacion_Padron_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const cargarRespaldoJSON = (e) => {
    const inputElement = e.target;
    const file = inputElement.files[0];
    if (!file || rawElectoralData.length === 0) { inputElement.value = null; return; }
    
    const normalize = (val) => String(val).trim().padStart(4, '0');

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const config = JSON.parse(event.target.result);
        const casillasData = config.casillas || config;
        const noEncontradas = [];

        const vinculadas = casillasData.map(c => {
          const isEspecial = String(c.tipo).startsWith('S');
          if (isEspecial) return { uid: c.uid || Date.now() + Math.random(), tipo: c.tipo, sede: { seccion: c.sedeRef.s }, alimentadoras: [] };
          const sede = rawElectoralData.find(m => normalize(m.seccion) === normalize(c.sedeRef.s) && normalize(m.localidad) === normalize(c.sedeRef.l) && normalize(m.manzana) === normalize(c.sedeRef.m)) || manzanaFaltante(c.sedeRef.s, c.sedeRef.l, c.sedeRef.m);
          if (sede.faltante) noEncontradas.push({ tipo: c.tipo, rol: 'Sede', seccion: c.sedeRef.s, localidad: c.sedeRef.l, manzana: c.sedeRef.m });
          const alimentadoras = (c.alimentadorasRefs || []).map(ref => {
              const mz = rawElectoralData.find(m => normalize(m.seccion) === normalize(ref.s) && normalize(m.localidad) === normalize(ref.l) && normalize(m.manzana) === normalize(ref.m));
              if (!mz) noEncontradas.push({ tipo: c.tipo, rol: 'Mz Integrante', seccion: ref.s, localidad: ref.l, manzana: ref.m });
              return mz || manzanaFaltante(ref.s, ref.l, ref.m);
          });
          return { uid: c.uid || Date.now() + Math.random(), tipo: c.tipo, sede, alimentadoras };
        }).filter(Boolean);

        if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
        isLocalActionActive.current = true;
        lastSavedJson.current = "";
        setCasillasGlobales(vinculadas);
        // Respaldos de antes de esta función no traen basicaSedePorSeccion: se deja intacto lo
        // que ya estaba cargado en vez de borrarlo, para no romper respaldos viejitos.
        if (config.basicaSedePorSeccion) setBasicaSedePorSeccion(config.basicaSedePorSeccion);
        setImportJsonAvisos({ totalOriginal: casillasData.length, totalCargadas: vinculadas.length, noEncontradas });
        setSuccessMessage(`Restaurado: ${vinculadas.length} Polígonos cargados.${noEncontradas.length > 0 ? ` ⚠ ${noEncontradas.length} manzana(s) no vienen en el padrón actual (se conservan en 0).` : ''}`);
        setTimeout(() => setSuccessMessage(null), 4000);
      } catch (err) { setErrorMessage("Error al procesar el archivo JSON."); }
      finally { inputElement.value = null; }
    };
    reader.readAsText(file);
  };

  // Aplica de verdad la asignación ya validada (y, si hacía falta, ya confirmada por el
  // usuario en el modal de "esta manzana ya está en otro lado").
  const aplicarAsignacion = () => {
    setErrorMessage(null);
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;

    // Se genera antes (en vez de dentro del updater) para poder enfocar ese mismo polígono
    // en "Polígonos Guardados" justo después — es la única sede nueva, ya que "Establecer
    // Sede" siempre deja la selección en una sola manzana.
    const nuevoUidSede = Date.now() + Math.random();

    setCasillasGlobales(prev => {
      let nuevasCasillas = [...prev];
      const idsSeleccionados = new Set(form.manzanasSeleccionadas.map(m => m.id));
      nuevasCasillas = nuevasCasillas.map(c => ({
        ...c, sede: (idsSeleccionados.has(c.sede?.id) && form.rol === 'sede') ? null : c.sede,
        alimentadoras: (c.alimentadoras || []).filter(a => !idsSeleccionados.has(a.id))
      })).filter(c => c.sede !== null || (c.alimentadoras && c.alimentadoras.length > 0) || String(c.tipo).startsWith('S'));

      if (form.rol === 'sede') {
        form.manzanasSeleccionadas.forEach(mzData => { nuevasCasillas.push({ uid: nuevoUidSede, tipo: form.tipoElegido, sede: { ...mzData }, alimentadoras: [] }); });
      } else {
        nuevasCasillas = nuevasCasillas.map(c => {
          if (String(c.uid) === String(form.casillaUidDestino)) {
            const idsExistentes = new Set((c.alimentadoras || []).map(a => a.id));
            const filtradas = form.manzanasSeleccionadas.filter(m => !idsExistentes.has(m.id));
            return { ...c, alimentadoras: [...(c.alimentadoras || []), ...filtradas] };
          }
          return c;
        });
      }
      return nuevasCasillas;
    });
    // Solo el polígono recién armado queda expandido; el resto se ve como listado colapsado.
    setCasillasExpandidas(new Set([String(form.rol === 'sede' ? nuevoUidSede : form.casillaUidDestino)]));
    setForm(prev => ({ ...prev, manzanasSeleccionadas: [] }));
    setSuccessMessage("Cambios aplicados.");
    setTimeout(() => setSuccessMessage(null), 2000);
  };

  const ejecutarAsignacion = () => {
    if (form.manzanasSeleccionadas.length === 0) return;
    if (form.rol === 'alimentadora') {
        if (!form.casillaUidDestino) { setErrorMessage("Error: Selecciona una Casilla Destino."); return; }
        const casillaDestino = casillasGlobales.find(c => String(c.uid) === String(form.casillaUidDestino));
        if (casillaDestino && casillaDestino.sede) {
            const seccionDestino = String(casillaDestino.sede.seccion);
            const difSeccion = form.manzanasSeleccionadas.find(m => String(m.seccion) !== seccionDestino);
            if (difSeccion) { setErrorMessage(`Bloqueo: No se pueden asignar manzanas entre diferentes secciones. (Sede en Sec ${f4(seccionDestino)} - Manzana en Sec ${f4(difSeccion.seccion)})`); return; }
        }
        const sedesIds = new Set(casillasGlobales.map(c => c.sede?.id));
        const invalidManzanas = form.manzanasSeleccionadas.filter(m => sedesIds.has(m.id));
        if (invalidManzanas.length > 0) { setErrorMessage(`Bloqueo: La manzana ya funge como SEDE.`); return; }
    }
    if (form.rol === 'sede') {
        const newSedesKeys = new Set();
        for (const mzData of form.manzanasSeleccionadas) {
            const key = `${mzData.seccion}-${form.tipoElegido}`;
            if (newSedesKeys.has(key)) { setErrorMessage(`Bloqueo: Múltiples sedes simultáneas.`); return; }
            newSedesKeys.add(key);
            const duplicate = casillasGlobales.find(c => String(c.sede?.seccion) === String(mzData.seccion) && String(c.tipo) === String(form.tipoElegido) && c.sede?.id !== mzData.id);
            if (duplicate) { setErrorMessage(`Bloqueo: Ya existe una Extraordinaria '${form.tipoElegido}' en la Sección ${f4(mzData.seccion)}.`); return; }
        }
    }

    // "Primero es la básica": una sección no puede quedarse con todos sus electores en
    // extraordinarias. Se cuenta por electores (padrón + lista), así que una básica que solo
    // conserva manzanas en 0 también cuenta como "sin básica". Los electores que la sección recibe
    // de otra asignada por menos de 100 sí cuentan para su básica.
    const destinoEsEspecial = form.rol === 'alimentadora' && String(casillasGlobales.find(c => String(c.uid) === String(form.casillaUidDestino))?.tipo || '').toUpperCase().startsWith('S');
    if (!destinoEsEspecial) {
      const secN = normalizarClave(form.seccionOrigen);
      const reclamadas = new Set();
      casillasGlobales.forEach(c => {
        if (String(c.tipo).toUpperCase().startsWith('S')) return;
        [c.sede, ...(c.alimentadoras || [])].filter(Boolean).forEach(m => { if (normalizarClave(m.seccion) === secN) reclamadas.add(claveManzana(m)); });
      });
      form.manzanasSeleccionadas.forEach(m => reclamadas.add(claveManzana(m)));
      const electores = (m) => (parseInt(m.padron) || 0) + (parseInt(m.lista) || 0);
      const mzsSeccion = rawElectoralData.filter(m => normalizarClave(m.seccion) === secN);
      const enExtras = mzsSeccion.filter(m => reclamadas.has(claveManzana(m))).reduce((t, m) => t + electores(m), 0);
      const enBasica = mzsSeccion.filter(m => !reclamadas.has(claveManzana(m))).reduce((t, m) => t + electores(m), 0);
      const recibidos = (remanentesBasica.recibeDe[secN] || []).reduce((t, o) => t + remanentesBasica.remanentes[o].pad + remanentesBasica.remanentes[o].lis, 0);
      if (enExtras > 0 && enBasica + recibidos === 0) {
        setErrorMessage(`Bloqueo: la Sección ${f4(form.seccionOrigen)} se quedaría sin básica — todos sus electores estarían en extraordinarias. Primero es la básica: deja en la básica al menos una manzana con electores.`);
        return;
      }
    }

    // Seguro de reasignación: si alguna manzana seleccionada ya pertenece a OTRA casilla
    // (sede o alimentadora) distinta al destino actual, no se mueve en silencio — se avisa
    // primero y se pide confirmar, porque a esa otra casilla se le quitaría de encima.
    const conflictos = [];
    form.manzanasSeleccionadas.forEach(mz => {
        for (const c of casillasGlobales) {
            if (form.rol === 'alimentadora' && String(c.uid) === String(form.casillaUidDestino)) continue;
            if (c.sede?.id === mz.id) {
                conflictos.push({ manzana: mz, tipoAnterior: String(c.tipo), rolAnterior: 'sede', quedariaVacia: (c.alimentadoras || []).length === 0 });
            } else if (c.alimentadoras?.some(a => a.id === mz.id)) {
                conflictos.push({ manzana: mz, tipoAnterior: String(c.tipo), rolAnterior: 'alimentadora', quedariaVacia: false });
            }
        }
    });

    if (conflictos.length > 0) {
        const detalle = conflictos.map(x => `Mz ${f4(x.manzana.manzana)} (hoy ${x.rolAnterior === 'sede' ? 'es la sede' : 'es Mz Integrante'} de ${x.tipoAnterior}${x.quedariaVacia ? ', que se quedaría sin manzanas y desaparecería' : ''})`).join('; ');
        setModalConfig({
            isOpen: true,
            message: `Atención: ${detalle}. Si confirmas, se quitarán de ahí y pasarán a esta nueva asignación. ¿Quieres continuar?`,
            onConfirm: () => aplicarAsignacion()
        });
        return;
    }

    aplicarAsignacion();
  };

  // Todo borrado pide confirmación ("¿Estás seguro?" + botón rojo), nunca borra directo.
  const confirmarBorrado = (mensaje, accion, etiqueta = 'Sí, borrar') => setModalConfig({ isOpen: true, message: mensaje, onConfirm: accion, confirmLabel: etiqueta, peligro: true });

  // Para cuando ya se confirmó que la manzana se dio de baja. Si era la sede, la primera integrante
  // pasa a ser la nueva sede; si era la única manzana, se borra la casilla.
  const quitarManzanaFaltante = (d) => {
    const k = `${normalizarClave(d.seccion)}|${normalizarClave(d.localidad)}|${normalizarClave(d.manzana)}`;
    const casilla = casillasGlobales.find(c => String(c.uid) === String(d.uid));
    if (!casilla) return;
    const resto = (casilla.alimentadoras || []).filter(a => claveManzana(a) !== k);
    const nombre = `la manzana ${f4(d.manzana)} (Sec ${f4(d.seccion)} · Loc ${f4(d.localidad)})`;
    const msg = d.rol !== 'SEDE' ? `¿Quitar ${nombre} de la ${d.tipo}? Hazlo solo si ya confirmaste que se dio de baja.`
      : resto.length ? `¿Quitar ${nombre} de la ${d.tipo}? Es su sede: la manzana ${f4(resto[0].manzana)} pasará a ser la nueva sede.`
      : `¿Quitar ${nombre}? Es la única manzana de la ${d.tipo} de la sección ${f4(d.seccion)}, así que se borra la casilla completa.`;
    confirmarBorrado(msg, () => {
      setCasillasGlobales(prev => prev.map(c => {
        if (String(c.uid) !== String(d.uid)) return c;
        const r = (c.alimentadoras || []).filter(a => claveManzana(a) !== k);
        if (d.rol !== 'SEDE') return { ...c, alimentadoras: r };
        return r.length ? { ...c, sede: r[0], alimentadoras: r.slice(1) } : null;
      }).filter(Boolean));
    }, 'Sí, quitar');
  };

  const desvincularManzana = (boothUid, mzId) => {
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;
    setCasillasGlobales(prev => prev.map(c => {
        if (String(c.uid) === String(boothUid)) return { ...c, alimentadoras: (c.alimentadoras || []).filter(a => a.id !== mzId) };
        return c;
    }));
  };
  
  // Reglas de casillas especiales: nomenclatura "S" + número (S1, S2…) y sin repetir la misma
  // nomenclatura dentro de una sección (la numeración es por sección: 0034 S1 y 0050 S1 sí pueden
  // convivir; dos 0034 S1, no).
  const nomenclaturaEspecial = (t) => String(t || '').replace(/\s+/g, '').toUpperCase();
  const especialYaExiste = (seccion, tipo) => casillasGlobales.some(c =>
    String(c.tipo).toUpperCase().startsWith('S') &&
    normalizarClave(c.sede?.seccion) === normalizarClave(seccion) &&
    nomenclaturaEspecial(c.tipo) === nomenclaturaEspecial(tipo));
  const siguienteEspecialLibre = (seccion) => { let n = 1; while (especialYaExiste(seccion, `S${n}`)) n++; return `S${n}`; };
  const errorEspecial = !especialForm.seccion ? ''
    : !/^S[1-9][0-9]*$/.test(nomenclaturaEspecial(especialForm.tipo)) ? 'La nomenclatura debe ser S seguida de un número: S1, S2…'
    : especialYaExiste(especialForm.seccion, especialForm.tipo) ? `La sección ${f4(especialForm.seccion)} ya tiene una ${nomenclaturaEspecial(especialForm.tipo)}. La siguiente libre es ${siguienteEspecialLibre(especialForm.seccion)}.`
    : '';

  // Asignar una sección de menos de 100 (que no se proyecta) a otra sección completa, o quitar la
  // asignación. Se guarda como { origen: destino } con claves de 4 dígitos.
  const abrirAsignarSeccion = (origen) => setModalAsignarSeccion({ isOpen: true, origen: String(origen), destino: '' });
  const guardarAsignacionSeccion = () => {
    const { origen, destino } = modalAsignarSeccion;
    if (!origen || !destino) return;
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;
    setSeccionesAsignadas(prev => ({ ...prev, [normalizarClave(origen)]: normalizarClave(destino) }));
    setModalAsignarSeccion({ isOpen: false, origen: '', destino: '' });
    setSuccessMessage(`Sección ${f4(origen)} asignada a la sección ${f4(destino)}: su padrón y lista ahora se proyectan allá.`);
  };
  const quitarAsignacionSeccion = (origen, destino) => confirmarBorrado(
    `Vas a quitar la asignación de la sección ${f4(origen)}${destino ? ` a la sección ${f4(destino)}` : ''}. Su padrón y lista regresan a su propia sección (y como tiene menos de 100, no se proyecta).`,
    () => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      isLocalActionActive.current = true;
      setSeccionesAsignadas(prev => { const n = { ...prev }; delete n[normalizarClave(origen)]; return n; });
    },
    'Sí, quitar'
  );

  const especialesOrdenadas = useMemo(() => casillasGlobales
    .filter(c => String(c.tipo).toUpperCase().startsWith('S'))
    .sort((a, b) => (parseInt(a.sede?.seccion) || 0) - (parseInt(b.sede?.seccion) || 0) || String(a.tipo).localeCompare(String(b.tipo), undefined, { numeric: true })), [casillasGlobales]);
  const borrarCasillaEspecial = (uid) => {
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;
    setCasillasGlobales(prev => prev.filter(x => x.uid !== uid));
    setEspecialPorBorrar(null);
  };
  const abrirCasillasEspeciales = () => { setEspecialPorBorrar(null); setModalEspecialConfig({ isOpen: true }); };

  const agregarCasillaEspecial = () => {
    if (!especialForm.seccion || errorEspecial) return;
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;
    setCasillasGlobales(prev => [...prev, { uid: Date.now() + Math.random(), tipo: nomenclaturaEspecial(especialForm.tipo), sede: { seccion: especialForm.seccion }, alimentadoras: [] }]);
    setEspecialForm({ seccion: "", tipo: "S1" });
  };

  const toggleManzanaSeleccionada = (mz) => {
    setErrorMessage(null);
    const assignment = getMzAssignment(mz.id);
    setForm(prev => {
      const isSelected = prev.manzanasSeleccionadas.find(m => m.id === mz.id);
      if (prev.rol === 'alimentadora' && assignment?.type === 'sede' && !isSelected) return prev;
      if (prev.rol === 'sede') return { ...prev, manzanasSeleccionadas: isSelected ? [] : [mz] };
      return { ...prev, manzanasSeleccionadas: isSelected ? prev.manzanasSeleccionadas.filter(m => m.id !== mz.id) : [...prev.manzanasSeleccionadas, mz] };
    });
  };

  const exportarValidacionManzanas = () => {
    if (!window.XLSX || casillasGlobales.length === 0) return;

    // 1) Agrupar, por sección, todas las manzanas que el diseño (extraordinarias) reclama, con su rol.
    const disenoPorSeccion = new Map(); // secId -> Map(claveManzana -> {rol, localidad, manzana, padron, lista})
    casillasGlobales.forEach(c => {
        if (String(c.tipo).startsWith('S')) return; // especiales fuera de alcance de este reporte
        const secId = normalizarClave(c.sede?.seccion);
        if (!c.sede?.manzana) return;
        if (!disenoPorSeccion.has(secId)) disenoPorSeccion.set(secId, new Map());
        const mapa = disenoPorSeccion.get(secId);
        mapa.set(claveManzana(c.sede), { rol: `SEDE ${c.tipo}`, localidad: c.sede.localidad, manzana: c.sede.manzana, padron: c.sede.padron, lista: c.sede.lista });
        (c.alimentadoras || []).forEach(a => {
            mapa.set(claveManzana(a), { rol: `MZ INTEGRANTE ${c.tipo}`, localidad: a.localidad, manzana: a.manzana, padron: a.padron, lista: a.lista });
        });
    });

    if (disenoPorSeccion.size === 0) return;

    // Si ya se comparó contra un corte anterior en esta sesión, usamos ese resultado para
    // distinguir básica que ya existía de básica genuinamente nueva. Si no, todo queda como BÁSICA.
    const usaComparacionAnterior = !!comparacionAnterior;
    const manzanasNuevasSet = usaComparacionAnterior
        ? new Set(comparacionAnterior.manzanasNuevas.map(m => claveManzana(m)))
        : new Set();

    // 2) Por cada sección proyectada con extraordinaria, comparar diseño completo (extraordinaria + básica) vs padrón actual.
    const filas = [];
    const resumenPorSeccion = [];
    let totalEncontradas = 0, totalNoEncontradas = 0, totalBasica = 0, totalNuevas = 0;

    [...disenoPorSeccion.keys()].sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0)).forEach(secId => {
        const diseno = disenoPorSeccion.get(secId);
        const mzsPadronSeccion = rawElectoralData.filter(m => normalizarClave(m.seccion) === secId);
        const padronPorClave = new Map(mzsPadronSeccion.map(m => [claveManzana(m), m]));
        const fed = mzsPadronSeccion.length > 0 ? String(mzsPadronSeccion[0].federal) : "N/A";
        const loc = mzsPadronSeccion.length > 0 ? String(mzsPadronSeccion[0].local) : "N/A";
        const mun = mzsPadronSeccion.length > 0 && mzsPadronSeccion[0].municipio ? String(mzsPadronSeccion[0].municipio).trim().padStart(3, '0') : "N/A";

        let encontradas = 0, noEncontradas = 0, basica = 0, nuevas = 0;

        // Manzanas del diseño (extraordinaria): ¿siguen en el padrón?
        [...diseno.entries()].sort((a, b) => a[1].rol.localeCompare(b[1].rol) || normalizarClave(a[1].manzana).localeCompare(normalizarClave(b[1].manzana))).forEach(([clave, info]) => {
            const actual = padronPorClave.get(clave);
            const estado = actual ? 'ENCONTRADA' : 'NO ENCONTRADA';
            if (actual) encontradas++; else noEncontradas++;
            filas.push({
                'DISTRITO FEDERAL': fed, 'DISTRITO LOCAL': loc, 'MUNICIPIO': mun, 'SECCIÓN': f4(secId),
                'ROL': info.rol, 'LOCALIDAD': f4(info.localidad), 'MANZANA': f4(info.manzana),
                'PADRÓN (DISEÑO)': Number(info.padron) || 0, 'PADRÓN (ACTUAL)': actual ? (Number(actual.padron) || 0) : '',
                'LISTA (DISEÑO)': Number(info.lista) || 0, 'LISTA (ACTUAL)': actual ? (Number(actual.lista) || 0) : '',
                'ESTADO': estado
            });
        });

        // Manzanas del padrón NO reclamadas por ninguna extraordinaria de esta sección: básica.
        // Si hay una comparación previa disponible, la básica que no existía antes se marca NUEVA de verdad.
        mzsPadronSeccion.slice().sort((a, b) => normalizarClave(a.manzana).localeCompare(normalizarClave(b.manzana))).forEach(m => {
            const clave = claveManzana(m);
            if (diseno.has(clave)) return;
            const esNueva = usaComparacionAnterior && manzanasNuevasSet.has(clave);
            if (esNueva) nuevas++; else basica++;
            filas.push({
                'DISTRITO FEDERAL': fed, 'DISTRITO LOCAL': loc, 'MUNICIPIO': mun, 'SECCIÓN': f4(secId),
                'ROL': 'BÁSICA', 'LOCALIDAD': f4(m.localidad), 'MANZANA': f4(m.manzana),
                'PADRÓN (DISEÑO)': '', 'PADRÓN (ACTUAL)': Number(m.padron) || 0,
                'LISTA (DISEÑO)': '', 'LISTA (ACTUAL)': Number(m.lista) || 0,
                'ESTADO': esNueva ? 'NUEVA' : 'BÁSICA'
            });
        });

        totalEncontradas += encontradas; totalNoEncontradas += noEncontradas; totalBasica += basica; totalNuevas += nuevas;
        resumenPorSeccion.push({ seccion: f4(secId), encontradas, noEncontradas, basica, nuevas, total: encontradas + noEncontradas + basica + nuevas });
    });

    const wb = window.XLSX.utils.book_new();
    const estiloHeaderVal = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };

    // Hoja Resumen
    const wsResumenData = [
        ['VALIDACIÓN DE MANZANAS: DISEÑO VS. PADRÓN CARGADO', '', '', '', '', ''],
        [`Distrito ${f4(distritoInfo.numero)}`, '', '', '', '', ''],
        [`Comparación contra corte anterior utilizada: ${usaComparacionAnterior ? 'SÍ' : 'NO (sube un corte anterior en "Comparar Padrón" para detectar básica genuinamente nueva)'}`, '', '', '', '', ''],
        [],
        ['Secciones proyectadas con extraordinaria', resumenPorSeccion.length, '', '', '', ''],
        ['Manzanas ENCONTRADAS', totalEncontradas, '', '', '', ''],
        ['Manzanas NO ENCONTRADAS', totalNoEncontradas, '', '', '', ''],
        ['Manzanas BÁSICA', totalBasica, '', '', '', ''],
        ['Manzanas NUEVAS', totalNuevas, '', '', '', ''],
        [],
        ['Sección', 'Encontradas', 'No Encontradas', 'Básica', 'Nuevas', 'Total Manzanas'],
        ...resumenPorSeccion.map(r => [r.seccion, r.encontradas, r.noEncontradas, r.basica, r.nuevas, r.total]),
    ];
    const wsResumen = window.XLSX.utils.aoa_to_sheet(wsResumenData);
    wsResumen['!cols'] = [{ wch: 32 }, { wch: 14 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 16 }];
    if (wsResumen['A1']) wsResumen['A1'].s = { font: { bold: true, sz: 14 } };
    const filaHeaderResumen = 10;
    for (let c = 0; c < 6; c++) { const addr = window.XLSX.utils.encode_cell({ r: filaHeaderResumen, c }); if (wsResumen[addr]) wsResumen[addr].s = estiloHeaderVal; }
    for (let r = filaHeaderResumen + 1; r < wsResumenData.length; r++) {
        if (wsResumenData[r][2] > 0) { const addr = window.XLSX.utils.encode_cell({ r, c: 2 }); if (wsResumen[addr]) wsResumen[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, font: { bold: true }, alignment: { horizontal: 'center' } }; }
    }
    window.XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

    // Hoja Detalle
    const headers = ['DISTRITO FEDERAL', 'DISTRITO LOCAL', 'MUNICIPIO', 'SECCIÓN', 'ROL', 'LOCALIDAD', 'MANZANA', 'PADRÓN (DISEÑO)', 'PADRÓN (ACTUAL)', 'LISTA (DISEÑO)', 'LISTA (ACTUAL)', 'ESTADO'];
    const wsDetalle = window.XLSX.utils.json_to_sheet(filas, { header: headers });
    wsDetalle['!cols'] = [{ wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
    for (let c = 0; c < headers.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsDetalle[addr]) wsDetalle[addr].s = estiloHeaderVal; }
    const coloresEstado = { 'ENCONTRADA': 'C6EFCE', 'NO ENCONTRADA': 'FFC7CE', 'BÁSICA': 'F2F2F2', 'NUEVA': 'DDEBF7' };
    for (let r = 1; r <= filas.length; r++) {
        const estado = filas[r - 1].ESTADO;
        const color = coloresEstado[estado] || 'FFFFFF';
        for (let c = 0; c < headers.length; c++) {
            const addr = window.XLSX.utils.encode_cell({ r, c });
            if (wsDetalle[addr]) wsDetalle[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: color } }, font: c === 11 ? { bold: true } : {}, alignment: { horizontal: 'center' } };
        }
    }
    wsDetalle['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: headers.length - 1 } }) };
    window.XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle Manzanas');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Validacion_Manzanas_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const exportarQGIS = () => {
    if (!window.XLSX) return;
    const statsPorSeccionQGIS = {};
    sections.forEach(secId => {
        const mzsDeEstaSeccion = rawElectoralData.filter(m => String(m.seccion) === secId);
        const fed = mzsDeEstaSeccion.length > 0 ? Number(mzsDeEstaSeccion[0].federal) || 35 : 35;
        const loc = mzsDeEstaSeccion.length > 0 ? Number(mzsDeEstaSeccion[0].local) || 0 : 0;
        const mun = mzsDeEstaSeccion.length > 0 && mzsDeEstaSeccion[0].municipio ? String(mzsDeEstaSeccion[0].municipio).trim().padStart(3, '0') : "000";
        statsPorSeccionQGIS[secId] = { fed, loc, mun, mzs: mzsDeEstaSeccion };
    });

    const wsQ_data = [ ["DISTRITO", "DISTRITO LOCAL", "MUNICIPIO", "SECCION", "LOCALIDAD", "MANZANA", "PADRON", "LISTA NOMINAL", "", "BÁSICA", "EXTRAORDINARIA", "MANZANA SEDE", "llave", "mz_atributos_casillas_tipo_cas", "mz_atributos_casillas_clave_Cas"] ];

    sections.forEach(secId => {
        const s = statsPorSeccionQGIS[secId];
        const destinoAsignadoQGIS = remanentesBasica.asignadaA[normalizarClave(secId)] ? remanentesBasica.remanentes[remanentesBasica.asignadaA[normalizarClave(secId)]].sec : null;
        const extraordinariasDeSeccion = casillasGlobales.filter(c => String(c.sede?.seccion) === secId && !String(c.tipo).startsWith('S') && extraTieneElectores(c));
        let asignacionesMzs = {};
        extraordinariasDeSeccion.forEach(ext => {
            if (ext.sede?.id) asignacionesMzs[ext.sede.id] = { tipo: ext.tipo, esSede: true };
            (ext.alimentadoras || []).forEach(a => { if (a.id) asignacionesMzs[a.id] = { tipo: ext.tipo, esSede: false }; });
        });
        let basicasMzsIds = [];
        s.mzs.forEach(mz => { if (!asignacionesMzs[mz.id]) basicasMzsIds.push(mz.id); });
        s.mzs.forEach(mz => {
            let marcaB = ""; let marcaE = ""; let marcaSede = "";
            if (asignacionesMzs[mz.id]) {
                marcaE = asignacionesMzs[mz.id].tipo;
                if (asignacionesMzs[mz.id].esSede) marcaSede = "*";
            } else {
                marcaB = "B";
                const sedeElegida = basicaSedePorSeccion[secId];
                if (sedeElegida ? claveManzana(mz) === sedeElegida : basicasMzsIds[0] === mz.id) marcaSede = "*";
            }
            if (destinoAsignadoQGIS) marcaSede = '';
            const tipoCas = marcaB || marcaE;
            const manzanaRaw = mz.manzana || '9999';
            const llave = `${secId}${mz.localidad}${manzanaRaw}`;
            const claveCas = `${destinoAsignadoQGIS || secId}-${tipoCas}`;
            wsQ_data.push([
                s.fed, s.loc, Number(s.mun), f4(secId), f4(mz.localidad), mz.manzana ? f4(mz.manzana) : "9999",
                parseInt(mz.padron) || 0, parseInt(mz.lista) || 0, "", marcaB, marcaE, marcaSede,
                llave, tipoCas, claveCas
            ]);
        });
    });

    const wsQ = window.XLSX.utils.aoa_to_sheet(wsQ_data);
    const csv = window.XLSX.utils.sheet_to_csv(wsQ);
    const blob = new Blob(["﻿" + csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `QGIS_Manzanas_D${distritoInfo.numero}_${obtenerFechaHoraArchivo()}.csv`);
  };

  const exportarProyeccionOficial = () => {
    if (!window.XLSX) return;
    const wb = window.XLSX.utils.book_new();
    const statsPorSeccion = {};
    sections.forEach(secId => {
      const mzsDeEstaSeccion = rawElectoralData.filter(m => String(m.seccion) === secId);
      const fed = mzsDeEstaSeccion.length > 0 ? Number(mzsDeEstaSeccion[0].federal) || 35 : 35;
      const loc = mzsDeEstaSeccion.length > 0 ? Number(mzsDeEstaSeccion[0].local) || 0 : 0;
      const mun = mzsDeEstaSeccion.length > 0 && mzsDeEstaSeccion[0].municipio ? String(mzsDeEstaSeccion[0].municipio).trim().padStart(3, '0') : "000";

      const padronSec = mzsDeEstaSeccion.reduce((sum, m) => sum + (parseInt(m.padron) || 0), 0);
      const listaSec = mzsDeEstaSeccion.reduce((sum, m) => sum + (parseInt(m.lista) || 0), 0);
      statsPorSeccion[secId] = { fed, loc, mun, padronSec, listaSec, basicas: 0, contiguas: 0, extraordinarias: 0, especiales: 0, mzs: mzsDeEstaSeccion };
    });

    // Secciones de menos de 100 asignadas: su padrón y lista pasan a la sección que las recibe, y la
    // aclaración va en la primera columna vacía después de los datos (sin encabezado).
    // La nota dice cuánto padrón y lista se mueve.
    const fmtN = (n) => Number(n || 0).toLocaleString('es-MX');
    const movido = {};
    consolidadoB_C.forEach(r => {
      if (r.asignadaA && statsPorSeccion[r.seccion] && statsPorSeccion[r.asignadaA]) {
        movido[r.seccion] = { pad: statsPorSeccion[r.seccion].padronSec, lis: statsPorSeccion[r.seccion].listaSec };
      }
    });
    const notaOrigen = (r) => `Padrón asignado a la sección ${f4(r.asignadaA)} (${fmtN(movido[r.seccion]?.pad)} de padrón y ${fmtN(movido[r.seccion]?.lis)} de lista)`;
    const notaDestino = (r) => {
      const origenes = (r.recibeDe || []).filter(o => movido[o]);
      if (!origenes.length) return '';
      const partes = origenes.map(o => `${fmtN(movido[o].pad)} de padrón y ${fmtN(movido[o].lis)} de lista de la sección ${f4(o)}`);
      return `Se le suman ${partes.join('; ')} (${origenes.length > 1 ? 'asignadas' : 'asignada'} por menos de 100)`;
    };
    consolidadoB_C.forEach(r => {
      if (movido[r.seccion]) {
        statsPorSeccion[r.asignadaA].padronSec += movido[r.seccion].pad;
        statsPorSeccion[r.asignadaA].listaSec += movido[r.seccion].lis;
        statsPorSeccion[r.seccion].padronSec = 0;
        statsPorSeccion[r.seccion].listaSec = 0;
        statsPorSeccion[r.seccion].nota = notaOrigen(r);
      }
      if (r.recibeDe && r.recibeDe.length && statsPorSeccion[r.seccion] && notaDestino(r)) {
        statsPorSeccion[r.seccion].nota = notaDestino(r);
      }
    });

    // Checks: "menores100" = básica de 1–99 que no se instala sale como 1 casilla;
    // "proporcional" = se cuenta el mayor entre padrón y lista y ambos se distribuyen en ese número.
    const menores100 = oficialMenores100;
    const proporcional = oficialProporcional;
    consolidadoB_C.forEach(r => {
      if (!statsPorSeccion[r.seccion]) return;
      let n = r.countPadron;
      if (!r.asignadaA) {
        if (proporcional) n = Math.max(r.countPadron, r.countLista);
        if (menores100 && n === 0 && r.countPadron === 0 && r.countLista === 0 && ((Number(r.padronRestante) || 0) > 0 || (Number(r.listaRestante) || 0) > 0)) n = 1;
      }
      if (n > 0) {
        statsPorSeccion[r.seccion].basicas = 1;
        statsPorSeccion[r.seccion].contiguas = (n - 1);
      }
    });

    casillasGlobales.forEach(c => {
      const secId = String(c.sede?.seccion);
      if (statsPorSeccion[secId]) {
        const st = calcularProyeccion(c);
        if (String(c.tipo).startsWith('S')) { statsPorSeccion[secId].especiales += st.totalMesasPadron; } 
        else { statsPorSeccion[secId].extraordinarias += proporcional ? Math.max(st.totalMesasPadron, st.totalMesasLista) : st.totalMesasPadron; }
      }
    });

    const ultimaFilaSeccion = 6 + sections.length;
    const ws1_data = [
      ["MÉXICO: Proyección de casillas ", "", "", "", "", "", "", "", "", "", "", "", ""], 
      ["", "", "", "", "", "", `Corte de padrón: ${fechaCorte}`, "", "", "", "", "", ""],
      [], 
      ["Distrito Federal", "Distrito Local", "Municipio", "Sección", "Padrón", "Lista Nominal", "", "Tipo de casilla seccional", "", "", "", "", "Total"], 
      ["", "", "", "", "", "", "", "Básica", "Contiguas", "Extraordinarias", "Especiales", "", ""], 
      ["", "", "", "", "", "", "Total:", {t:'n', f:`SUM(H7:H${ultimaFilaSeccion})`}, {t:'n', f:`SUM(I7:I${ultimaFilaSeccion})`}, {t:'n', f:`SUM(J7:J${ultimaFilaSeccion})`}, {t:'n', f:`SUM(K7:K${ultimaFilaSeccion})`}, "", {t:'n', f:"SUM(H6:L6)"}] 
    ];

    let rowIdx = 7;
    sections.forEach(secId => {
      const s = statsPorSeccion[secId];
      ws1_data.push([
        String(s.fed).padStart(2, '0'), String(s.loc).padStart(2, '0'), s.mun, String(f4(secId)), s.padronSec, s.listaSec, "",
        s.basicas, s.contiguas, s.extraordinarias, s.especiales, "",
        {t: 'n', f: `SUM(H${rowIdx}:K${rowIdx})`},
        ...(s.nota ? [s.nota] : [])
      ]);
      rowIdx++;
    });

    const ws1 = window.XLSX.utils.aoa_to_sheet(ws1_data);
    ws1['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } }, { s: { r: 1, c: 6 }, e: { r: 1, c: 12 } }, 
      { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } }, { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } }, 
      { s: { r: 3, c: 2 }, e: { r: 4, c: 2 } }, { s: { r: 3, c: 3 }, e: { r: 4, c: 3 } }, 
      { s: { r: 3, c: 4 }, e: { r: 4, c: 4 } }, { s: { r: 3, c: 5 }, e: { r: 4, c: 5 } }, 
      { s: { r: 3, c: 7 }, e: { r: 3, c: 10 } }, { s: { r: 3, c: 12 }, e: { r: 4, c: 12 } } 
    ];
    ws1['!cols'] = [{wch:11.3}, {wch:13.5}, {wch:13.5}, {wch:11}, {wch:11}, {wch:14.5}, {wch:7.5}, {wch:11.5}, {wch:11.5}, {wch:11.5}, {wch:11.5}, {wch:3.5}, {wch:11.5}];
    ws1['!rows'] = [{ hpt: 27.65 }, { hpt: 27.65 }, { hpt: 13 }, { hpt: 15 }, { hpt: 13 }, { hpt: 13 }];

    const estiloTituloS = { fill: { patternType: 'solid', fgColor: { rgb: 'C5C9CC' } }, font: { bold: true, sz: 11 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderPrincipalS = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderTipoCasillaS = { fill: { patternType: 'solid', fgColor: { rgb: '828A91' } }, font: { bold: false, sz: 8, color: { rgb: '000000' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: { top: { style: 'medium' }, bottom: { style: 'thin' } } };
    const estiloSubHeaderTipoCasillaS = { fill: { patternType: 'solid', fgColor: { rgb: '828A91' } }, font: { bold: false, sz: 8, color: { rgb: '000000' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: { bottom: { style: 'medium' } } };
    const estiloHeaderTotalS = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloFilaTotalS = { fill: { patternType: 'solid', fgColor: { rgb: 'FFF2CC' } }, font: { bold: true, sz: 8 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloFilaTotalGrandeS = { fill: { patternType: 'solid', fgColor: { rgb: 'FFF2CC' } }, font: { bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' } };

    if (ws1['A1']) ws1['A1'].s = estiloTituloS;
    ['A2','B2','C2','D2','E2','F2','G2'].forEach(addr => { if (ws1[addr]) ws1[addr].s = estiloTituloS; });
    ['A4','B4','C4','D4','E4','F4'].forEach(addr => { if (ws1[addr]) ws1[addr].s = estiloHeaderPrincipalS; });
    if (ws1['H4']) ws1['H4'].s = estiloHeaderTipoCasillaS;
    if (ws1['M4']) ws1['M4'].s = estiloHeaderTotalS;
    ['H5','I5','J5','K5'].forEach(addr => { if (ws1[addr]) ws1[addr].s = estiloSubHeaderTipoCasillaS; });
    if (ws1['G6']) ws1['G6'].s = estiloFilaTotalGrandeS;
    ['H6','I6','J6','K6'].forEach(addr => { if (ws1[addr]) ws1[addr].s = estiloFilaTotalS; });
    if (ws1['L6']) ws1['L6'].s = estiloFilaTotalGrandeS;
    if (ws1['M6']) ws1['M6'].s = estiloFilaTotalGrandeS;

    const estiloDatoCentradoS = { alignment: { horizontal: 'center' } };
    sections.forEach((secId, idx) => {
        const r = 7 + idx;
        ['A','B','C','D','E','F','H','I','J','K','M'].forEach(col => {
            const cell = ws1[`${col}${r}`];
            if (cell) cell.s = estiloDatoCentradoS;
        });
    });

    window.XLSX.utils.book_append_sheet(wb, ws1, "Sección");

    const ws2_data = [
      ["MÉXICO: Proyección de casillas ", "", "", "", "", "", "", ""], [],
      ["Distrito Federal", "Distrito Local", "Municipio", "Sección", "Casilla", "", "Padrón Electoral", "Lista Nominal"],
      ["", "", "", "", "", "", "", ""]
    ];

    // Casillas y reparto de cada fila. Sin checks: como siempre (padrón y lista cada uno en sus casillas).
    // menores100: básica de 1–99 = 1 casilla con todo. proporcional: padrón y lista se distribuyen en el
    // mayor número; la lista recibida por asignación va completa a la básica (B), no a las contiguas.
    const casillasDeFila = (row) => {
      let n = Math.max(row.countPadron, row.countLista);
      if (row.asignadaA || row.categoria === 'ESPECIAL') return { n, dp: row.distPadron, dl: row.distLista };
      const pad = Number(row.padronRef) || 0, lis = Number(row.listaRef) || 0;
      if (menores100 && n === 0 && row.categoria === 'BASICA' && (pad > 0 || lis > 0)) return { n: 1, dp: [{ nombre: 'B', valor: pad }], dl: [{ nombre: 'B', valor: lis }] };
      if (!proporcional || n === 0) return { n, dp: row.distPadron, dl: row.distLista };
      const nombres = Array.from({ length: n }, (_, i) => String(i));
      const recibida = row.categoria === 'BASICA' ? (Number(row.listaRecibida) || 0) : 0;
      const dl = obtenerDistribucionArray(lis - recibida, nombres);
      if (recibida && dl[0]) dl[0].valor += recibida;
      return { n, dp: obtenerDistribucionArray(pad, nombres), dl };
    };

    filasConsolidadoFinal.forEach(row => {
      const { n: numCasillas, dp, dl } = casillasDeFila(row);
      const s = statsPorSeccion[row.seccion];
      const notaRecibe = row.categoria === 'BASICA' && row.recibeDe && row.recibeDe.length && notaDestino(row) ? [notaDestino(row)] : [];
      if (row.asignadaA) {
        ws2_data.push([ String(s.fed).padStart(2, '0'), String(s.loc).padStart(2, '0'), s.mun, f4(row.seccion), "", "", 0, 0, notaOrigen(row) ]);
      } else if (numCasillas === 0 && (row.padronRef > 0 || row.listaRef > 0)) {
        ws2_data.push([ String(s.fed).padStart(2, '0'), String(s.loc).padStart(2, '0'), s.mun, f4(row.seccion), "", "", Number(row.padronRef), Number(row.listaRef), ...notaRecibe ]);
      } else {
        for (let i = 0; i < numCasillas; i++) {
          let nomenclaturaCasilla = '';
          if (row.categoria === 'ESPECIAL') { nomenclaturaCasilla = row.nomenclaturaPadron; }
          else if (row.categoria === 'EXTRAORDINARIA') { const tipoExtra = String(row.nomenclaturaPadron || row.nomenclaturaLista || '').split(',')[0].trim(); nomenclaturaCasilla = i === 0 ? tipoExtra : `${tipoExtra}C${i}`; }
          else { nomenclaturaCasilla = i === 0 ? 'B' : `C${i}`; }
          const valorPadron = dp[i] ? dp[i].valor : 0;
          const valorLista = dl[i] ? dl[i].valor : 0;
          ws2_data.push([ String(s.fed).padStart(2, '0'), String(s.loc).padStart(2, '0'), s.mun, f4(row.seccion), nomenclaturaCasilla, "", valorPadron, valorLista, ...(i === 0 ? notaRecibe : []) ]);
        }
      }
    });

    const ws2 = window.XLSX.utils.aoa_to_sheet(ws2_data);
    ws2['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } }, { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
      { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } }, { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } },
      { s: { r: 2, c: 3 }, e: { r: 3, c: 3 } }, { s: { r: 2, c: 4 }, e: { r: 3, c: 4 } },
      { s: { r: 2, c: 6 }, e: { r: 3, c: 6 } }, { s: { r: 2, c: 7 }, e: { r: 3, c: 7 } }
    ];
    ws2['!cols'] = [{wch:11.3}, {wch:13.5}, {wch:13.5}, {wch:11}, {wch:11}, {wch:3.5}, {wch:15}, {wch:15}];
    ws2['!rows'] = [{ hpt: 27.65 }, { hpt: 27.65 }];

    const estiloTituloC = { fill: { patternType: 'solid', fgColor: { rgb: 'C5C9CC' } }, font: { bold: true, sz: 11 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderPrincipalC = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderPadronListaC = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, font: { bold: true, sz: 10, color: { rgb: '000000' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    if (ws2['A1']) ws2['A1'].s = estiloTituloC;
    ['A3','B3','C3','D3','E3'].forEach(addr => { if (ws2[addr]) ws2[addr].s = estiloHeaderPrincipalC; });
    ['G3','H3'].forEach(addr => { if (ws2[addr]) ws2[addr].s = estiloHeaderPadronListaC; });
    for (let r = 5; r <= ws2_data.length; r++) {
        ['A','B','C','D','E','G','H'].forEach(col => {
            const cell = ws2[`${col}${r}`];
            if (cell) cell.s = { alignment: { horizontal: 'center' } };
        });
    }

    window.XLSX.utils.book_append_sheet(wb, ws2, "Casilla");

    const ws3_data = [ ["DISTRITO", "DISTRITO LOCAL", "MUNICIPIO", "SECCION", "LOCALIDAD", "MANZANA", "PADRON", "LISTA NOMINAL", "", "BÁSICA", "EXTRAORDINARIA", "MANZANA SEDE"] ];
    const seccionesConExtra = sections.filter(sec => statsPorSeccion[sec].extraordinarias > 0);
    
    seccionesConExtra.forEach(secId => {
      const s = statsPorSeccion[secId];
      const extraordinariasDeSeccion = casillasGlobales.filter(c => String(c.sede?.seccion) === secId && !String(c.tipo).startsWith('S') && extraTieneElectores(c));
      let asignacionesMzs = {};
      extraordinariasDeSeccion.forEach(ext => {
         if(ext.sede?.id) asignacionesMzs[ext.sede.id] = { tipo: ext.tipo, esSede: true };
         (ext.alimentadoras || []).forEach(a => { if(a.id) asignacionesMzs[a.id] = { tipo: ext.tipo, esSede: false }; });
      });
      let basicasMzsIds = [];
      s.mzs.forEach(mz => { if(!asignacionesMzs[mz.id]) basicasMzsIds.push(mz.id); });
      s.mzs.forEach(mz => {
          let marcaB = ""; let marcaE = ""; let marcaSede = "";
          if (asignacionesMzs[mz.id]) {
              marcaE = asignacionesMzs[mz.id].tipo; 
              if (asignacionesMzs[mz.id].esSede) marcaSede = "*";
          } else {
              marcaB = "B";
              const sedeElegida = basicaSedePorSeccion[secId];
              if (sedeElegida ? claveManzana(mz) === sedeElegida : basicasMzsIds[0] === mz.id) marcaSede = "*";
          }
          ws3_data.push([
              String(s.fed).padStart(2, '0'), String(s.loc).padStart(2, '0'), s.mun, f4(secId), f4(mz.localidad), mz.manzana ? f4(mz.manzana) : "9999",
              parseInt(mz.padron) || 0, parseInt(mz.lista) || 0, "", marcaB, marcaE, marcaSede
          ]);
      });
    });

    const ws3 = window.XLSX.utils.aoa_to_sheet(ws3_data);
    ws3['!cols'] = [{wch:10}, {wch:15}, {wch:11}, {wch:10}, {wch:11}, {wch:10}, {wch:9}, {wch:15}, {wch:3.5}, {wch:9}, {wch:16}, {wch:16}];
    ws3['!rows'] = [{ hpt: 26 }];

    const estiloHeaderPrincipalE = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderBasicaE = { fill: { patternType: 'solid', fgColor: { rgb: '4472C4' } }, font: { bold: false, sz: 9, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderExtraordinariaE = { fill: { patternType: 'solid', fgColor: { rgb: '65BFCB' } }, font: { bold: false, sz: 9, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloHeaderManzanaSedeE = { fill: { patternType: 'solid', fgColor: { rgb: 'FFFF00' } }, font: { bold: false, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    ['A1','B1','C1','D1','E1','F1','G1','H1'].forEach(addr => { if (ws3[addr]) ws3[addr].s = estiloHeaderPrincipalE; });
    if (ws3['J1']) ws3['J1'].s = estiloHeaderBasicaE;
    if (ws3['K1']) ws3['K1'].s = estiloHeaderExtraordinariaE;
    if (ws3['L1']) ws3['L1'].s = estiloHeaderManzanaSedeE;
    for (let r = 2; r <= ws3_data.length; r++) {
        ['A','B','C','D','E','F','G','H','J','K','L'].forEach(col => {
            const cell = ws3[`${col}${r}`];
            if (cell) cell.s = { alignment: { horizontal: 'center' } };
        });
    }

    window.XLSX.utils.book_append_sheet(wb, ws3, "Extraordinarias");
    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Proyeccion_corte_D${distritoInfo.numero}${menores100 ? '_menores100' : ''}${proporcional ? '_proporcional' : ''}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const exportarReporteObservaciones = () => {
    if (!window.XLSX) return;

    const wb = window.XLSX.utils.book_new();
    const headerStyle = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const dataCellStyle = { alignment: { horizontal: 'center' } };
    const estiloVariacion = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    const estiloMenos100 = { fill: { patternType: 'solid', fgColor: { rgb: 'DDD4CE' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    const estiloCerca750 = { fill: { patternType: 'solid', fgColor: { rgb: 'B2B2B2' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    const estiloRiesgoAlto = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { bold: true, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center' } };
    const estiloRiesgoMedio = { fill: { patternType: 'solid', fgColor: { rgb: '828A91' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    const estiloRiesgoBajo = { fill: { patternType: 'solid', fgColor: { rgb: 'C5C9CC' } }, font: { bold: true }, alignment: { horizontal: 'center' } };

    // --- HOJA 1: RESUMEN ---
    const cercaCorte750 = filasObservadas.filter(f => f.esCercaCorte750);
    const wsResumen_data = [
      [`Reporte de Observaciones — Distrito ${distritoInfo.numero}`],
      [`Corte de padrón: ${fechaCorte || 'N/A'}`],
      [],
      ['Observación', 'Registros detectados'],
      ['Variación Padrón/Lista', filasObservadas.filter(f => f.esVariacion).length],
      ['Menos de 100 electores', filasObservadas.filter(f => f.esMenos100).length],
      [`Cerca del corte de 750 (margen de ${MARGEN_CORTE_750} o menos)`, cercaCorte750.length],
      [`   · Riesgo ALTO (a 5 electores o menos)`, cercaCorte750.filter(f => f.nivelRiesgo750 === 'ALTO').length],
      [`   · Riesgo MEDIO (a 6-10 electores)`, cercaCorte750.filter(f => f.nivelRiesgo750 === 'MEDIO').length],
      [`   · Riesgo BAJO (a 11-15 electores)`, cercaCorte750.filter(f => f.nivelRiesgo750 === 'BAJO').length],
      [],
      ['Total de registros con al menos una observación', filasObservadas.length],
    ];
    const wsResumen = window.XLSX.utils.aoa_to_sheet(wsResumen_data);
    wsResumen['!cols'] = [{ wch: 46 }, { wch: 18 }];
    if (wsResumen['A1']) wsResumen['A1'].s = { font: { bold: true, sz: 14 } };
    ['A4', 'B4'].forEach(addr => { if (wsResumen[addr]) wsResumen[addr].s = headerStyle; });
    window.XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

    // --- HOJA 2: DETALLE ---
    const headers = ['Distrito Federal', 'Distrito Local', 'Municipio', 'Sección', 'Categoría', 'Nomenclatura Padrón', 'Nomenclatura Lista', 'Padrón', 'Lista Nominal', 'Variación P/L', 'Menos de 100', 'Cerca del Corte 750', 'Margen al Corte', 'Nivel de Riesgo', 'Observaciones'];
    const rows = [headers, ...filasObservadas.map(f => [
      f.fed, f.loc, f.mun, f4(f.seccion), f.categoria, f.nomenclaturaPadron || '', f.nomenclaturaLista || '',
      Number(f.padronRef) || 0, Number(f.listaRef) || 0,
      f.esVariacion ? 'SÍ' : '', f.esMenos100 ? 'SÍ' : '', f.esCercaCorte750 ? 'SÍ' : '',
      f.textoMargen750 || '', f.nivelRiesgo750 || '', f.observaciones
    ])];

    const wsDetalle = window.XLSX.utils.aoa_to_sheet(rows);
    wsDetalle['!cols'] = headers.map(h => ({ wch: Math.max(14, Math.min(h.length + 4, 26)) }));
    headers.forEach((_, i) => { const addr = window.XLSX.utils.encode_cell({ r: 0, c: i }); if (wsDetalle[addr]) wsDetalle[addr].s = headerStyle; });
    filasObservadas.forEach((f, idx) => {
      const excelRow = idx + 2; // fila 1 = encabezados
      ['A','B','C','D','E','F','G','H','I','M'].forEach(col => { const addr = `${col}${excelRow}`; if (wsDetalle[addr]) wsDetalle[addr].s = dataCellStyle; });
      if (f.esVariacion) { const addr = `J${excelRow}`; if (wsDetalle[addr]) wsDetalle[addr].s = estiloVariacion; }
      if (f.esMenos100) { const addr = `K${excelRow}`; if (wsDetalle[addr]) wsDetalle[addr].s = estiloMenos100; }
      if (f.esCercaCorte750) { const addr = `L${excelRow}`; if (wsDetalle[addr]) wsDetalle[addr].s = estiloCerca750; }
      if (f.nivelRiesgo750) {
        const addr = `N${excelRow}`;
        const estilo = f.nivelRiesgo750 === 'ALTO' ? estiloRiesgoAlto : f.nivelRiesgo750 === 'MEDIO' ? estiloRiesgoMedio : estiloRiesgoBajo;
        if (wsDetalle[addr]) wsDetalle[addr].s = estilo;
      }
    });
    wsDetalle['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: headers.length - 1 } }) };
    window.XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Reporte_Observaciones_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  // Resumen Distrital en PDF, pensado para presentarse: primero el panorama (cifras clave y
  // gráficas), después cada tema una sola vez, y al final un anexo con los listados de detalle.
  // Colores: solo la paleta del Manual INE (ver COLORES_GRAFICA); toda barra lleva su valor escrito.
  const exportarInformeEjecutivoPDF = () => {
    if (!window.jspdf || isPdfLibLoading) { setErrorMessage("La librería de PDF aún está cargando. Intenta de nuevo."); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    // Manual INE: textos en Gris Oxford, líneas en Gris claro, filas alternas en Gris cálido.
    doc.autoTableSetDefaults({ styles: { textColor: [69, 66, 72], lineColor: [197, 201, 204] }, alternateRowStyles: { fillColor: [221, 212, 206] } });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 40;
    const anchoUtil = pageWidth - margin * 2;
    const C = { oxford: [69, 66, 72], beige: [197, 169, 137], grisMedio: [130, 138, 145], gris: [178, 178, 178], grisClaro: [197, 201, 204], grisCalido: [221, 212, 206], negro: [0, 0, 0], blanco: [255, 255, 255] };
    const fmt = (n) => n === null || n === undefined ? '—' : Number(n).toLocaleString('es-MX');
    const conSigno = (n) => `${n > 0 ? '+' : ''}${Number(n).toLocaleString('es-MX')}`;
    let y;
    let numSeccion = 1;

    const asegurarEspacio = (alto) => { if (y + alto > pageHeight - 45) { doc.addPage(); y = 50; } };
    const titulo = (texto, altoMinimo = 140) => {
      y += 10;
      asegurarEspacio(altoMinimo);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...C.negro);
      doc.text(`${numSeccion++}. ${texto}`, margin, y);
      doc.setDrawColor(...C.beige); doc.setLineWidth(1.5); doc.line(margin, y + 5, margin + 40, y + 5);
      y += 20;
    };
    const nota = (texto) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.oxford);
      const lineas = doc.splitTextToSize(texto, anchoUtil);
      asegurarEspacio(lineas.length * 10 + 4);
      doc.text(lineas, margin, y);
      y += lineas.length * 10 + 4;
    };

    // Fila de cifras clave (tarjetas en Gris cálido con filete Beige).
    const tarjetas = (items) => {
      const gap = 8, alto = 48;
      const ancho = (anchoUtil - gap * (items.length - 1)) / items.length;
      asegurarEspacio(alto + 8);
      items.forEach(([etiqueta, valor], i) => {
        const x = margin + i * (ancho + gap);
        doc.setFillColor(...C.grisCalido); doc.rect(x, y, ancho, alto, 'F');
        doc.setFillColor(...C.beige); doc.rect(x, y, ancho, 3, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(items.length > 5 ? 14 : 16); doc.setTextColor(...C.negro);
        doc.text(String(valor), x + ancho / 2, y + 26, { align: 'center' });
        doc.setFontSize(6.5); doc.setTextColor(...C.oxford);
        doc.text(doc.splitTextToSize(etiqueta.toUpperCase(), ancho - 8), x + ancho / 2, y + 37, { align: 'center' });
      });
      y += alto + 10;
    };

    const leyenda = (series) => {
      let lx = margin;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      series.forEach(s => {
        doc.setFillColor(...s.color); doc.rect(lx, y - 7, 8, 8, 'F');
        doc.setTextColor(...C.oxford); doc.text(s.nombre, lx + 11, y);
        lx += 11 + doc.getTextWidth(s.nombre) + 16;
      });
      y += 10;
    };

    // Barras horizontales de una o más series, con el valor escrito al final de cada barra.
    const barras = ({ filas, series, etiqueta, anchoEtiqueta = 130 }) => {
      const altoBarra = 9, sep = 2, sepFila = 8;
      const altoBloque = altoBarra * series.length + sep * (series.length - 1);
      asegurarEspacio(Math.min(200, filas.length * (altoBloque + sepFila) + 20));
      if (series.length > 1) leyenda(series);
      const max = Math.max(1, ...filas.flatMap(f => f.valores.map(v => v || 0)));
      const anchoBarras = anchoUtil - anchoEtiqueta - 70;
      filas.forEach(f => {
        asegurarEspacio(altoBloque + sepFila);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...C.oxford);
        const lineas = doc.splitTextToSize(f.label, anchoEtiqueta - 6);
        doc.text(lineas, margin, y + altoBloque / 2 + 3 - (lineas.length - 1) * 4.5);
        doc.setDrawColor(...C.grisClaro); doc.setLineWidth(0.6);
        doc.line(margin + anchoEtiqueta, y - 1, margin + anchoEtiqueta, y + altoBloque + 1);
        series.forEach((s, i) => {
          const v = f.valores[i] || 0;
          const by = y + i * (altoBarra + sep);
          const w = v > 0 ? Math.max(2, anchoBarras * v / max) : 0;
          if (w > 0) { doc.setFillColor(...s.color); doc.rect(margin + anchoEtiqueta, by, w, altoBarra, 'F'); }
          doc.setFont('helvetica', i === series.length - 1 ? 'bold' : 'normal'); doc.setFontSize(7.5); doc.setTextColor(...C.oxford);
          doc.text(etiqueta ? etiqueta(f, i) : fmt(v), margin + anchoEtiqueta + w + 4, by + altoBarra - 1.5);
        });
        y += altoBloque + sepFila;
      });
      y += 4;
    };

    // Barra 100% apilada (partes de un todo con orden natural), con 2pt de separación entre tramos.
    const barraApilada = (segmentos) => {
      const total = segmentos.reduce((t, s) => t + s.valor, 0);
      const pct = (v) => total ? Math.round(v / total * 1000) / 10 : 0;
      const alto = 22;
      asegurarEspacio(alto + 30);
      let x = margin;
      segmentos.forEach(s => {
        const w = total ? anchoUtil * s.valor / total : 0;
        if (w <= 0) return;
        doc.setFillColor(...s.color); doc.rect(x, y, Math.max(0.5, w - 2), alto, 'F');
        if (w > 44) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...s.texto); doc.text(`${pct(s.valor)}%`, x + (w - 2) / 2, y + alto / 2 + 3, { align: 'center' }); }
        x += w;
      });
      y += alto + 14;
      let lx = margin;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      segmentos.forEach(s => {
        const txt = `${s.label}: ${fmt(s.valor)} (${pct(s.valor)}%)`;
        doc.setFillColor(...s.color); doc.rect(lx, y - 7, 8, 8, 'F');
        doc.setTextColor(...C.oxford); doc.text(txt, lx + 11, y);
        lx += 11 + doc.getTextWidth(txt) + 16;
      });
      y += 12;
    };

    // Columnas pequeñas por corte (una escala por panel, nunca dos ejes). La última columna es
    // el armado actual y va en Gris Oxford; los cortes anteriores en Gris.
    const panelesColumnas = (paneles, etiquetas) => {
      const columnas = 2, gap = 18, altoPanel = 118;
      const anchoPanel = (anchoUtil - gap) / columnas;
      for (let p = 0; p < paneles.length; p += columnas) {
        asegurarEspacio(altoPanel + 6);
        paneles.slice(p, p + columnas).forEach((panel, c) => {
          const x0 = margin + c * (anchoPanel + gap);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...C.oxford);
          doc.text(panel.titulo, x0, y + 8);
          const areaY = y + 22, areaH = 64;
          const n = panel.valores.length;
          const ancho = Math.min(42, (anchoPanel - (n - 1) * 6) / n);
          const max = Math.max(1, ...panel.valores.map(v => v || 0));
          doc.setDrawColor(...C.grisClaro); doc.setLineWidth(0.6); doc.line(x0, areaY + areaH, x0 + anchoPanel, areaY + areaH);
          panel.valores.forEach((v, i) => {
            const bx = x0 + i * (ancho + 6);
            const ultimo = i === n - 1;
            if (v !== null) {
              const h = Math.max(1.5, areaH * 0.85 * v / max);
              doc.setFillColor(...(ultimo ? C.oxford : C.gris)); doc.rect(bx, areaY + areaH - h, ancho, h, 'F');
              doc.setFont('helvetica', ultimo ? 'bold' : 'normal'); doc.setFontSize(6.5); doc.setTextColor(...C.oxford);
              doc.text(fmt(v), bx + ancho / 2, areaY + areaH - h - 3, { align: 'center' });
            } else {
              doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...C.grisMedio);
              doc.text('sin dato', bx + ancho / 2, areaY + areaH - 3, { align: 'center' });
            }
            doc.setFont('helvetica', ultimo ? 'bold' : 'normal'); doc.setFontSize(6); doc.setTextColor(...C.oxford);
            doc.text(doc.splitTextToSize(etiquetas[i], ancho + 4).slice(0, 2), bx + ancho / 2, areaY + areaH + 9, { align: 'center' });
          });
        });
        y += altoPanel;
      }
    };

    // ---------- Encabezado ----------
    doc.setFillColor(...C.oxford);
    doc.rect(0, 0, pageWidth, 90, 'F');
    doc.setFillColor(...C.beige);
    doc.rect(0, 90, pageWidth, 4, 'F');
    doc.setTextColor(...C.blanco);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
    doc.text('RESUMEN DISTRITAL', margin, 40);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12);
    doc.text(`Distrito ${f4(distritoInfo.numero)}${cabeceraDistrital ? ` — ${cabeceraDistrital}` : ''} · Estado de México`, margin, 62);
    doc.setFontSize(9);
    doc.text(`Corte de padrón: ${fechaCorte || 'N/A'}  ·  Generado: ${new Date().toLocaleString('es-MX')}`, margin, 78);
    y = 116;

    // ---------- Panorama ----------
    tarjetas([
      ['Casillas (padrón)', fmt(totalCasillasDistrito.totalPadron)],
      ['Casillas (lista nominal)', fmt(totalCasillasDistrito.totalLista)],
      ['Padrón electoral', fmt(totalesPadronLista.padron)],
      ['Lista nominal', fmt(totalesPadronLista.lista)],
      ['Secciones', fmt(sections.length)],
      ['Municipios', fmt(totalMunicipios)],
    ]);

    titulo('Casillas por tipo', 150);
    barras({ filas: filasTiposCasilla, series: [{ nombre: 'Por padrón', color: C.oxford }, { nombre: 'Por lista nominal', color: C.beige }] });

    if (municipiosDelDistrito.length > 1) {
      titulo('Casillas por municipio', 120);
      barras({
        filas: [...municipiosDelDistrito].sort((a, b) => b.casillas - a.casillas).map(m => ({ label: m.nombre, valores: [m.casillas], porcentaje: m.porcentaje })),
        series: [{ nombre: 'Casillas', color: C.oxford }],
        etiqueta: (f) => `${fmt(f.valores[0])} (${f.porcentaje.toFixed(1)}%)`,
        anchoEtiqueta: 150,
      });
    } else if (municipiosDelDistrito.length === 1) {
      nota(`Todo el distrito está en el municipio de ${municipiosDelDistrito[0].nombre} (${fmt(municipiosDelDistrito[0].casillas)} casillas).`);
    }

    // ---------- Alertas (el listado por sección va en el anexo) ----------
    const filasVariacion = filasObservadas.filter(f => f.esVariacion);
    const filasMenos100 = filasObservadas.filter(f => f.esMenos100);
    const filasCerca750 = filasObservadas.filter(f => f.esCercaCorte750);
    titulo('Alertas y observaciones', 90);
    tarjetas([
      ['Secciones con variación padrón / lista', fmt(countVariacion)],
      ['Secciones con menos de 100 electores', fmt(countMenos100)],
      [`Secciones cerca del corte de 750 (margen de ${MARGEN_CORTE_750} o menos)`, fmt(countCercaCorte750)],
    ]);
    if (filasVariacion.length + filasMenos100.length + filasCerca750.length > 0) nota('El listado de secciones de cada alerta está en el Anexo, al final del documento.');

    // ---------- Ubicación y tipos de domicilio ----------
    const completas = seccionesUbicacion.filter(s => s.estado.startsWith('completo')).length;
    const parciales = seccionesUbicacion.filter(s => s.estado === 'parcial').length;
    const sinAsignar = seccionesUbicacion.filter(s => s.estado === 'sin_asignar').length;
    titulo('Ubicación de casillas (domicilios por sección)', 120);
    // Escala ordinal de grises: más oscuro = más avanzado.
    barraApilada([
      { label: 'Completo', valor: completas, color: C.oxford, texto: C.blanco },
      { label: 'Parcial', valor: parciales, color: C.grisMedio, texto: C.negro },
      { label: 'Sin asignar', valor: sinAsignar, color: C.gris, texto: C.negro },
    ]);
    const totalDomicilios = Object.values(conteoTiposDomicilio).reduce((s, n) => s + n, 0);
    if (totalDomicilios > 0) {
      y += 6;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...C.oxford);
      asegurarEspacio(80);
      doc.text('Tipos de domicilio', margin, y); y += 12;
      barras({
        filas: Object.entries(conteoTiposDomicilio).sort((a, b) => b[1] - a[1]).map(([tipo, n]) => ({ label: tipo, valores: [n], secciones: seccionesPorTipoDomicilio[tipo] || 0 })),
        series: [{ nombre: 'Domicilios', color: C.oxford }],
        etiqueta: (f) => `${fmt(f.valores[0])} (${(f.valores[0] / totalDomicilios * 100).toFixed(1)}%) · ${f.secciones} secc.`,
        anchoEtiqueta: 150,
      });
    }

    // ---------- Comparativo vs 2023-2024 ----------
    if (comparativo2024) {
      titulo('Comparativo vs Proceso 2023-2024', 160);
      barras({
        filas: [['Básicas', 'basicas'], ['Contiguas', 'contiguas'], ['Extraordinarias', 'extraordinarias'], ['Extraordinarias contiguas', 'extraordinariasContiguas'], ['Especiales', 'especiales']].map(([label, key]) => ({ label, key, valores: [comparativo2024.conteo2024[key], comparativo2024.conteoActual[key]] })),
        series: [{ nombre: 'Proceso 2023-2024', color: C.grisMedio }, { nombre: 'Este proceso', color: C.oxford }],
        etiqueta: (f, i) => i === 0 ? fmt(f.valores[0]) : `${fmt(f.valores[1])} (${conSigno(comparativo2024.diffs[f.key])})`,
      });
      nota(`Secciones: ${fmt(comparativo2024.totalSecciones2024)} en 2023-2024 y ${fmt(comparativo2024.totalSeccionesActual)} hoy.${comparativo2024.seccionesNuevas.length ? ` Nuevas (${comparativo2024.seccionesNuevas.length}): ${comparativo2024.seccionesNuevas.join(', ')}.` : ''}${comparativo2024.seccionesDesaparecidas.length ? ` Desaparecidas (${comparativo2024.seccionesDesaparecidas.length}): ${comparativo2024.seccionesDesaparecidas.join(', ')}.` : ''}`);
    }

    // ---------- Evolución por corte (versiones guardadas) ----------
    if (historialVersiones && historialVersiones.fotos.length >= 2) {
      // Hasta 6 cortes para que quepa en carta; el historial completo va en el Excel de análisis.
      const fotosPdf = historialVersiones.fotos.slice(-6);
      const etiquetasPdf = fotosPdf.map(f => f.id === 'actual' ? 'Actual' : (f.fechaCorte || f.nombre));
      titulo('Evolución de la proyección por corte', 260);
      const serie = (fn) => fotosPdf.map(f => { const v = fn(f); return typeof v === 'number' && !isNaN(v) ? v : null; });
      panelesColumnas([
        { titulo: 'Padrón electoral del distrito', valores: serie(f => f.padronDistrito?.padron) },
        { titulo: 'Casillas del distrito (por padrón)', valores: serie(f => f.resumenDistrito?.totalPadron) },
        { titulo: 'Casillas extraordinarias (por padrón)', valores: serie(f => sumaExtras(f, 'casillasPadron')) },
        { titulo: 'Padrón atendido por extraordinarias', valores: serie(f => sumaExtras(f, 'padron')) },
      ], etiquetasPdf);
      // Tabla única de indicadores: cada celda muestra su cambio contra el corte anterior.
      const cols = fotosPdf.length + 1;
      const cuerpo = [];
      let g = null;
      filasIndicadores(fotosPdf).forEach(f => {
        if (f.grupo !== g) { g = f.grupo; cuerpo.push([{ content: g, colSpan: cols, styles: { fillColor: C.beige, textColor: C.negro, fontStyle: 'bold' } }]); }
        cuerpo.push([f.concepto, ...f.valores.map((v, i) => {
          const prev = i > 0 ? f.valores[i - 1] : null;
          const base = fmtNum(v, f.esPorcentaje);
          return v !== null && prev !== null && v !== prev ? `${base} (${fmtDiferencia(v - prev, f.esPorcentaje)})` : base;
        })]);
      });
      asegurarEspacio(120);
      doc.autoTable({
        startY: y, margin: { left: margin, right: margin }, theme: 'grid',
        styles: { fontSize: 7, cellPadding: 3 }, headStyles: { fillColor: C.oxford, textColor: 255, fontStyle: 'bold' },
        head: [['Indicador', ...fotosPdf.map(f => `${f.id === 'actual' ? 'Actual' : f.nombre}${f.fechaCorte ? `\n${f.fechaCorte}` : ''}`)]],
        body: cuerpo,
      });
      y = doc.lastAutoTable.finalY + 6;
      nota('Entre paréntesis: cambio contra el corte anterior.');
    }

    // ---------- Cambios en extraordinarias entre las dos versiones elegidas en pantalla ----------
    if (comparacionVersiones) {
      const cv = comparacionVersiones;
      titulo(`Cambios en extraordinarias: ${cv.A.id === 'actual' ? 'Actual' : cv.A.nombre} vs ${cv.B.id === 'actual' ? 'Actual' : cv.B.nombre}`, 120);
      tarjetas(['nueva', 'eliminada', 'armado', 'casillas', 'padron', 'igual'].map(k => [ESTADOS_CAMBIO[k].label, fmt(cv.conteo[k] || 0)]));
      const relevantes = cv.detalle.filter(d => ESTADOS_RELEVANTES.includes(d.estado));
      if (relevantes.length > 0) {
        doc.autoTable({
          startY: y, margin: { left: margin, right: margin }, theme: 'grid',
          styles: { fontSize: 7, cellPadding: 3 }, headStyles: { fillColor: C.oxford, textColor: 255, fontStyle: 'bold' },
          columnStyles: { 6: { cellWidth: 200 } },
          head: [['Movimiento', 'Sección', 'Casilla', 'Casillas', 'Mzas', 'Padrón', 'Qué cambió']],
          body: relevantes.map(d => [
            ESTADOS_CAMBIO[d.estado].label, d.seccion, d.tipo,
            `${d.antes ? textoCasillas(d.antes) : '—'} -> ${d.despues ? textoCasillas(d.despues) : '—'}`,
            `${d.antes ? d.antes.manzanas.length : '—'} -> ${d.despues ? d.despues.manzanas.length : '—'}`,
            `${d.antes ? fmt(d.antes.padron) : '—'} -> ${d.despues ? fmt(d.despues.padron) : '—'}`,
            // La fuente estándar del PDF no trae la flecha "→".
            describirCambioExtra(d).replace(/→/g, '->'),
          ]),
        });
        y = doc.lastAutoTable.finalY + 6;
      } else {
        nota('Ninguna extraordinaria se agregó, eliminó ni cambió de armado o de número de casillas.');
      }
      if (cv.conteo.padron > 0) nota(`${cv.conteo.padron} extraordinaria(s) conservan manzanas y casillas; solo cambió su padrón/lista (detalle en el Excel de análisis).`);
    }

    // ---------- Anexo: listado de secciones por alerta ----------
    const tablaDetalleAlerta = (subtitulo, color, filas, colExtraHead, colExtraBody) => {
      if (filas.length === 0) return;
      asegurarEspacio(70);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...C.oxford);
      doc.text(subtitulo, margin, y);
      y += 6;
      doc.autoTable({
        startY: y, margin: { left: margin, right: margin }, theme: 'grid',
        // Texto blanco solo sobre Gris Oxford; sobre Beige/Gris medio no alcanza el contraste del manual.
        styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: color, textColor: color[0] < 100 ? 255 : [0, 0, 0], fontStyle: 'bold' },
        head: [['Sección', 'Categoría', 'Padrón', 'Lista', ...colExtraHead]],
        body: filas.map(f => [f4(f.seccion), f.categoria, String(f.padronRef), String(f.listaRef), ...colExtraBody(f)]),
      });
      y = doc.lastAutoTable.finalY + 16;
    };
    if (filasVariacion.length + filasMenos100.length + filasCerca750.length > 0) {
      doc.addPage(); y = 50;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...C.negro);
      doc.text('Anexo · Secciones con alertas', margin, y);
      doc.setDrawColor(...C.beige); doc.setLineWidth(1.5); doc.line(margin, y + 5, margin + 40, y + 5);
      y += 24;
      tablaDetalleAlerta(`Variación padrón / lista (${filasVariacion.length})`, C.oxford, filasVariacion, [], () => []);
      tablaDetalleAlerta(`Menos de 100 electores (${filasMenos100.length})`, C.beige, filasMenos100, [], () => []);
      tablaDetalleAlerta(`Cerca del corte de 750 (${filasCerca750.length})`, C.grisMedio, filasCerca750, ['Margen al corte', 'Riesgo'], (f) => [f.textoMargen750, f.nivelRiesgo750]);
    }

    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.setTextColor(...C.oxford);
      doc.text(`Proyector Cloud · Distrito ${f4(distritoInfo.numero)} · Página ${i} de ${totalPages}`, margin, pageHeight - 20);
    }

    doc.save(`Resumen_Distrital_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.pdf`);
  };

  const exportarRespaldoEquipamiento = () => {
      const data = { mamparasPorCasilla: mamparasPorCasilla, equipConfig: equipConfig };
      const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
      downloadBlob(blob, `BACKUP_EQUIPAMIENTO_D${distritoInfo.numero}.json`);
  };

  const importarRespaldoEquipamiento = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const config = JSON.parse(event.target.result);
              if (config.mamparasPorCasilla) setMamparasPorCasilla(config.mamparasPorCasilla);
              if (config.equipConfig) setEquipConfig(config.equipConfig);
              setModalConfig({ isOpen: true, message: 'Configuración de Equipamiento cargada con éxito.', onConfirm: () => {} });
          } catch (err) { setModalConfig({ isOpen: true, message: 'Error al leer el archivo de respaldo.', onConfirm: () => {} }); } 
          finally { e.target.value = null; }
      };
      reader.readAsText(file);
  };

  const marcarTodasMamparas = (tipo) => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      isLocalActionActive.current = true;
      const nuevoEstado = {};
      todasLasCasillasEquipamiento.forEach(c => { nuevoEstado[c.id] = tipo; });
      setMamparasPorCasilla(nuevoEstado);
  };

  const marcarSeleccionAsignacion = (tipo) => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      isLocalActionActive.current = true;
      setMamparasPorCasilla(prev => {
          const next = { ...prev };
          seleccionAsignacion.forEach(id => { next[id] = tipo; });
          return next;
      });
      setSeleccionAsignacion([]);
  };

  const exportarReporteEquipamientoMCU = () => {
    if (!window.XLSX) return;
    const headerStyleIne = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const totalesRowStyle = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center' } };
    const dataCellStyle = { font: { sz: 10 }, alignment: { horizontal: 'center' } };

    const wb = window.XLSX.utils.book_new();

    // Precios de renta (mobiliario): solo se agrega la columna de costo si se configuró algún
    // precio — si nunca se desbloqueó el candado, el reporte sale igual que antes.
    const precioMesaNum = parseFloat(equipConfig.precioMesa) || 0;
    const precioSillaNum = parseFloat(equipConfig.precioSilla) || 0;
    const incluirCostoRenta = precioMesaNum > 0 || precioSillaNum > 0;

    // --- HOJA 1: EQUIPAMIENTO MCU ---
    const headers = [
      "Municipio", "Sección", "Casilla", "Tipo Espacio", "Tipo de Domicilio",
      "Tablones/Mesas", "Sillas FMDCU", "Sillas RPP Nacionales", "Sillas RPP Locales", "Sillas Urna", "Sillas Total",
      ...(incluirCostoRenta ? ["Costo Mobiliario (Renta)"] : []),
      "Canceles (INE)", "Mamparas (INE)", "Urna Federal (INE)", "Marcadora Credenciales (INE)",
      "Líquido Indeleble (INE)", "Marcadores Boletas (INE)",
      "Urnas Locales (OPL)", "Base Porta Urna (OPL)", "Cancel IEEM (OPL)"
    ];
    const rows = [headers];
    const totales = Array(headers.length - 5).fill(0);

    todasLasCasillasEquipamiento.forEach(c => {
      const tipo = mamparasPorCasilla[c.id] || 'mampara';
      const req = calcularEquipamientoCasilla(equipConfig.totalElecciones, tipo === 'mampara', equipConfig);
      const asign = ubicacionCasillas[claveCasillaUbicacion(c.seccion, c.nombre)];
      const tipoDomicilio = asign ? (domicilios[asign.domicilioId]?.tipoDomicilio || 'SIN TIPO') : 'SIN ASIGNAR';
      const costoFila = incluirCostoRenta ? [Math.round((req.mobiliario.tablonesMesas * precioMesaNum + req.sillas.total * precioSillaNum) * 100) / 100] : [];
      const fila = [
        c.municipio, f4(c.seccion), c.nombre, tipo === 'mampara' ? 'Mampara Especial' : 'Cancel', tipoDomicilio,
        req.mobiliario.tablonesMesas, req.sillas.fmdcu, req.sillas.nacionales, req.sillas.locales, req.sillas.urna, req.sillas.total,
        ...costoFila,
        req.materialIne.canceles, req.materialIne.mamparas, req.materialIne.urnasFederales, req.materialIne.marcadorasCredenciales,
        req.materialIne.liquidosIndelebles, req.materialIne.marcadoresBoletas,
        req.materialOpl.urnasLocales, req.materialOpl.basesPortaUrna, req.materialOpl.cancelPorCasilla
      ];
      rows.push(fila);
      fila.slice(5).forEach((v, i) => { totales[i] += Number(v) || 0; });
    });

    const totalesRowIdx = rows.length;
    rows.push(["", "", "", "TOTALES DISTRITALES", "", ...totales]);

    const ws = window.XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = headers.map(h => ({ wch: Math.max(12, Math.min(h.length + 2, 24)) }));
    headers.forEach((_, i) => { const addr = window.XLSX.utils.encode_cell({ r: 0, c: i }); if (ws[addr]) ws[addr].s = headerStyleIne; });
    const costoColIndex = headers.indexOf("Costo Mobiliario (Renta)");
    const dataCellStyleCosto = { ...dataCellStyle, numFmt: '"$"#,##0.00' };
    const totalesRowStyleCosto = { ...totalesRowStyle, numFmt: '"$"#,##0.00' };
    for (let r = 1; r < totalesRowIdx; r++) {
      for (let c = 0; c < headers.length; c++) { const addr = window.XLSX.utils.encode_cell({ r, c }); if (ws[addr]) ws[addr].s = (c === costoColIndex) ? dataCellStyleCosto : dataCellStyle; }
    }
    for (let c = 0; c < headers.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: totalesRowIdx, c }); if (ws[addr]) ws[addr].s = (c === costoColIndex) ? totalesRowStyleCosto : totalesRowStyle; }
    window.XLSX.utils.book_append_sheet(wb, ws, "Equipamiento MCU");

    // --- HOJA 2: DOMICILIOS (mamparas de accesibilidad por domicilio) ---
    const headersDom = ['Municipio', 'Sección', 'Domicilio', 'Tipo de Domicilio', 'Categoría', 'N° Casillas', 'Casillas que lo componen', 'Mamparas de Accesibilidad Requeridas'];
    const rowsDom = [headersDom];
    mamparasAccesibilidadPorDomicilio.detalle.forEach(g => {
        rowsDom.push([g.municipio, f4(g.seccion), g.domicilio, g.tipoDomicilio || 'SIN ASIGNAR', g.categoria, g.numCasillas, g.casillas.join(', '), g.mamparas]);
    });
    const totalRowIdxDom = rowsDom.length;
    rowsDom.push(['', '', '', '', 'TOTALES', mamparasAccesibilidadPorDomicilio.detalle.reduce((s, g) => s + g.numCasillas, 0), '', mamparasAccesibilidadPorDomicilio.total]);

    const wsDom = window.XLSX.utils.aoa_to_sheet(rowsDom);
    wsDom['!cols'] = [{ wch: 11 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 40 }, { wch: 16 }];
    headersDom.forEach((_, i) => { const addr = window.XLSX.utils.encode_cell({ r: 0, c: i }); if (wsDom[addr]) wsDom[addr].s = headerStyleIne; });
    for (let r = 1; r < totalRowIdxDom; r++) {
      for (let c = 0; c < headersDom.length; c++) { const addr = window.XLSX.utils.encode_cell({ r, c }); if (wsDom[addr]) wsDom[addr].s = dataCellStyle; }
    }
    for (let c = 0; c < headersDom.length; c++) { const addr = window.XLSX.utils.encode_cell({ r: totalRowIdxDom, c }); if (wsDom[addr]) wsDom[addr].s = totalesRowStyle; }
    window.XLSX.utils.book_append_sheet(wb, wsDom, "Domicilios");

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Reporte Equipamiento MCU Distrito ${f4(distritoInfo.numero)} ${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const sortedCasillasGlobales = useMemo(() => {
    return [...casillasGlobales].sort((a, b) => {
      const secA = parseInt(a.sede?.seccion) || 0;
      const secB = parseInt(b.sede?.seccion) || 0;
      if (secA !== secB) return secA - secB;
      return String(a.tipo).localeCompare(String(b.tipo), undefined, { numeric: true });
    });
  }, [casillasGlobales]);

  const sections = useMemo(() => {
    if (!rawElectoralData.length) return [];
    const municipioPorSeccion = {};
    rawElectoralData.forEach(d => {
        const sec = String(d.seccion);
        if (!(sec in municipioPorSeccion) && d.municipio) municipioPorSeccion[sec] = String(d.municipio).trim();
    });
    return [...new Set(rawElectoralData.map(d => String(d.seccion)))].sort((a, b) => {
        const munA = municipioPorSeccion[a] || '';
        const munB = municipioPorSeccion[b] || '';
        const munCompare = munA.localeCompare(munB, undefined, { numeric: true });
        if (munCompare !== 0) return munCompare;
        return a.localeCompare(b, undefined, { numeric: true });
    });
  }, [rawElectoralData]);

  const totalesPadronLista = useMemo(() => {
    return rawElectoralData.reduce((acc, m) => {
        acc.padron += parseInt(m.padron) || 0;
        acc.lista += parseInt(m.lista) || 0;
        return acc;
    }, { padron: 0, lista: 0 });
  }, [rawElectoralData]);

  const totalMunicipios = useMemo(() => {
    return new Set(rawElectoralData.map(m => String(m.municipio).trim()).filter(Boolean)).size;
  }, [rawElectoralData]);

  const sectionsPorNumero = useMemo(() => {
    return [...sections].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [sections]);

  const localidadesDisp = useMemo(() => {
    if (!form.seccionOrigen) return [];
    return [...new Set(rawElectoralData.filter(d => String(d.seccion) === String(form.seccionOrigen)).map(d => String(d.localidad)))].sort();
  }, [rawElectoralData, form.seccionOrigen]);

  // Municipio de la sección sede activa en la Mesa de Armado, para resolver nombres de localidad
  // contra el catálogo fijo (los códigos de localidad se numeran dentro de cada municipio).
  const municipioSeccionOrigen = useMemo(() => {
    if (!form.seccionOrigen) return '';
    const mz = rawElectoralData.find(d => String(d.seccion) === String(form.seccionOrigen));
    return mz ? mz.municipio : '';
  }, [rawElectoralData, form.seccionOrigen]);

  const resumenLocalidadesMesa = useMemo(() => {
    const res = {};
    if (!form.seccionOrigen) return res;
    rawElectoralData.filter(m => String(m.seccion) === String(form.seccionOrigen)).forEach(m => {
      const k = String(m.localidad);
      if (!res[k]) res[k] = { padron: 0, ceros: 0, manzanas: 0 };
      res[k].padron += parseInt(m.padron) || 0;
      res[k].manzanas += 1;
      if ((parseInt(m.padron) || 0) === 0 && (parseInt(m.lista) || 0) === 0) res[k].ceros += 1;
    });
    return res;
  }, [rawElectoralData, form.seccionOrigen]);

  const manzanasTablero = useMemo(() => {
    if (!form.seccionOrigen || !form.localidad) return [];
    return rawElectoralData.filter(m => String(m.seccion) === String(form.seccionOrigen) && String(m.localidad) === String(form.localidad));
  }, [rawElectoralData, form.seccionOrigen, form.localidad]);

  const totalesSeleccion = useMemo(() => {
    return form.manzanasSeleccionadas.reduce((acc, m) => {
      acc.padron += (parseInt(m.padron) || 0); acc.lista += (parseInt(m.lista) || 0); return acc;
    }, { padron: 0, lista: 0 });
  }, [form.manzanasSeleccionadas]);

  const sedesActivas = useMemo(() => sortedCasillasGlobales.filter(c => c.sede !== null && !String(c.tipo).startsWith('S')), [sortedCasillasGlobales]);

  // Por cada sección que ya tiene una extraordinaria armada, las manzanas que le quedaron a la
  // básica (las que ninguna extraordinaria reclamó como sede o Mz Integrante). Se listan todas
  // las secciones con al menos una manzana sobrante — aunque solo quede una, se deja confirmar
  // explícitamente (antes se ocultaban esas secciones asumiendo que "no había nada que decidir",
  // pero eso las dejaba sin poder confirmarse nunca para el envío oficial).
  // Manzanas con 0 electores (dadas de alta en cartografía): dónde quedó cada una — en una
  // extraordinaria (como sede o integrante), en la básica de una sección con extraordinaria, o en la
  // básica de una sección sin extraordinaria. Agrupadas por sección y localidad.
  const manzanasEnCero = useMemo(() => {
    const vacio = { secciones: [], total: 0, enExtra: 0, enBasica: 0, localidadesSinElectores: 0 };
    if (!rawElectoralData.length) return vacio;
    const esCero = (m) => (parseInt(m.padron) || 0) === 0 && (parseInt(m.lista) || 0) === 0;
    const asignacion = new Map();
    sedesActivas.forEach(c => {
      asignacion.set(claveManzana(c.sede), { tipo: String(c.tipo), rol: 'sede' });
      (c.alimentadoras || []).forEach(a => asignacion.set(claveManzana(a), { tipo: String(c.tipo), rol: 'integrante' }));
    });
    const seccionesConExtra = new Set(sedesActivas.map(c => normalizarClave(c.sede.seccion)));
    const padronLocalidad = new Map();
    rawElectoralData.forEach(m => { const k = `${normalizarClave(m.seccion)}|${normalizarClave(m.localidad)}`; padronLocalidad.set(k, (padronLocalidad.get(k) || 0) + (parseInt(m.padron) || 0)); });
    const porSeccion = new Map();
    let enExtra = 0;
    rawElectoralData.filter(esCero).forEach(m => {
      const s = normalizarClave(m.seccion);
      if (!porSeccion.has(s)) porSeccion.set(s, { seccion: m.seccion, conExtra: seccionesConExtra.has(s), localidades: new Map(), total: 0 });
      const sec = porSeccion.get(s);
      const l = normalizarClave(m.localidad);
      if (!sec.localidades.has(l)) sec.localidades.set(l, { localidad: m.localidad, municipio: m.municipio, nombre: m.nombreLocalidad, sinElectores: padronLocalidad.get(`${s}|${l}`) === 0, manzanas: [] });
      const a = asignacion.get(claveManzana(m)) || null;
      if (a) enExtra += 1;
      sec.localidades.get(l).manzanas.push({ m, asignacion: a });
      sec.total += 1;
    });
    const secciones = [...porSeccion.values()]
      .map(sec => ({ ...sec, localidades: [...sec.localidades.values()].map(l => ({ ...l, manzanas: l.manzanas.sort((x, y) => String(x.m.manzana).localeCompare(String(y.m.manzana), undefined, { numeric: true })) })).sort((x, y) => String(x.localidad).localeCompare(String(y.localidad), undefined, { numeric: true })) }))
      .sort((x, y) => String(x.seccion).localeCompare(String(y.seccion), undefined, { numeric: true }));
    const total = secciones.reduce((t, sec) => t + sec.total, 0);
    return {
      secciones, total, enExtra, enBasica: total - enExtra,
      localidadesSinElectores: secciones.reduce((t, sec) => t + sec.localidades.filter(l => l.sinElectores).length, 0),
    };
  }, [rawElectoralData, sedesActivas]);

  // Lleva la Mesa de Armado a esa sección y localidad: si la sección ya tiene extraordinaria, en modo
  // "agregar manzanas" a la primera; si no, en modo "crear casilla nueva".
  const abrirEnMesaDeArmado = (seccion, localidad) => {
    const extrasSeccion = sedesActivas.filter(c => normalizarClave(c.sede.seccion) === normalizarClave(seccion));
    if (extrasSeccion.length > 0) setForm(f => ({ ...f, rol: 'alimentadora', casillaUidDestino: String(extrasSeccion[0].uid), seccionOrigen: String(extrasSeccion[0].sede.seccion), localidad: String(localidad), manzanasSeleccionadas: [] }));
    else setForm(f => ({ ...f, rol: 'sede', tipoElegido: f.tipoElegido || 'E1', seccionOrigen: String(seccion), localidad: String(localidad), manzanasSeleccionadas: [] }));
  };

  const exportarManzanasEnCero = () => {
    if (!window.XLSX || manzanasEnCero.total === 0) return;
    const XL = window.XLSX;
    const header = ['Sección', 'Municipio', 'Localidad', 'Nombre de localidad', 'Manzana', 'Localidad completa sin electores', 'Dónde está'];
    const rows = [header];
    manzanasEnCero.secciones.forEach(sec => sec.localidades.forEach(l => l.manzanas.forEach(({ m, asignacion }) => rows.push([
      f4(sec.seccion), m.municipio || '', f4(l.localidad), nombreLocalidad(m.municipio, m.localidad) || m.nombreLocalidad || '', f4(m.manzana),
      l.sinElectores ? 'Sí' : 'No',
      asignacion ? (asignacion.rol === 'sede' ? `Sede de ${asignacion.tipo}` : `Integrante de ${asignacion.tipo}`) : sec.conExtra ? 'Básica (sección con extraordinaria)' : 'Básica (sección sin extraordinaria)',
    ]))));
    const ws = XL.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 9 }, { wch: 10 }, { wch: 10 }, { wch: 32 }, { wch: 10 }, { wch: 18 }, { wch: 34 }];
    const estiloHeader = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    header.forEach((_, c) => { const a = XL.utils.encode_cell({ r: 0, c }); if (ws[a]) ws[a].s = estiloHeader; });
    ws['!autofilter'] = { ref: XL.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: header.length - 1 } }) };
    const wb = XL.utils.book_new();
    XL.utils.book_append_sheet(wb, ws, 'Manzanas en 0');
    XL.writeFile(aplicarFuenteInstitucional(wb), `Manzanas_en_0_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const basicaSedeCandidatas = useMemo(() => {
    if (!rawElectoralData.length || sedesActivas.length === 0) return [];
    const seccionesConExtra = [...new Set(sedesActivas.map(c => String(c.sede.seccion)))];
    return seccionesConExtra.map(secId => {
      const mzsSeccion = rawElectoralData.filter(m => String(m.seccion) === secId);
      const reclamadas = new Set();
      sedesActivas.filter(c => String(c.sede.seccion) === secId).forEach(c => {
        reclamadas.add(claveManzana(c.sede));
        (c.alimentadoras || []).forEach(a => reclamadas.add(claveManzana(a)));
      });
      const manzanas = mzsSeccion
        .filter(m => !reclamadas.has(claveManzana(m)))
        .sort((a, b) => String(a.localidad).localeCompare(String(b.localidad), undefined, { numeric: true }) || String(a.manzana).localeCompare(String(b.manzana), undefined, { numeric: true }));
      return { seccion: secId, manzanas };
    })
      .filter(s => s.manzanas.length > 0)
      .sort((a, b) => a.seccion.localeCompare(b.seccion, undefined, { numeric: true }));
  }, [rawElectoralData, sedesActivas]);

  const exportarReporteConflictosDiseno = () => {
    if (!window.XLSX || conflictosDiseno.total === 0) return;
    const wb = window.XLSX.utils.book_new();
    const estiloHeaderConf = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' } };

    const seccionesAfectadas = [...new Set(conflictosDiseno.desaparecidas.map(m => String(m.seccion).trim()))];
    const localidadesAfectadas = [...new Set(conflictosDiseno.desaparecidas.map(m => `${f4(m.seccion)}-${f4(m.localidad)}`))];
    const wsResumenData = [
        ['REPORTE DE CONFLICTOS: DISEÑO VS. PADRÓN CARGADO', ''],
        [`Distrito ${f4(distritoInfo.numero)}`, ''],
        [],
        ['Manzanas del armado que no vienen en el padrón (se conservan en 0)', conflictosDiseno.desaparecidas.length],
        ['Secciones con manzanas afectadas', seccionesAfectadas.length],
        ['Localidades con manzanas afectadas', localidadesAfectadas.length],
    ];
    const wsResumen = window.XLSX.utils.aoa_to_sheet(wsResumenData);
    wsResumen['!cols'] = [{ wch: 62 }, { wch: 14 }];
    if (wsResumen['A1']) wsResumen['A1'].s = { font: { bold: true, sz: 14 } };
    window.XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

    const hojaDesap = [['Tipo de Casilla', 'Rol', 'Sección', 'Localidad', 'Manzana'],
        ...conflictosDiseno.desaparecidas.map(m => [String(m.tipo), m.rol, f4(m.seccion), f4(m.localidad), f4(m.manzana)])];
    const wsDesap = window.XLSX.utils.aoa_to_sheet(hojaDesap);
    wsDesap['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
    for (let c = 0; c < 5; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsDesap[addr]) wsDesap[addr].s = estiloHeaderConf; }
    for (let r = 1; r < hojaDesap.length; r++) { for (let c = 0; c < 5; c++) { const addr = window.XLSX.utils.encode_cell({ r, c }); if (wsDesap[addr]) wsDesap[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, alignment: { horizontal: 'center' } }; } }
    window.XLSX.utils.book_append_sheet(wb, wsDesap, 'No vienen en el padrón');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Conflictos_Diseno_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const exportarReporteImportacionJSON = () => {
    if (!window.XLSX || !importJsonAvisos) return;
    const wb = window.XLSX.utils.book_new();
    const estiloHeaderImp = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' } };

    const wsResumenData = [
        ['REPORTE DE IMPORTACIÓN DE RESPALDO', ''],
        [`Distrito ${f4(distritoInfo.numero)}`, ''],
        [],
        ['Polígonos en el respaldo', importJsonAvisos.totalOriginal],
        ['Polígonos cargados exitosamente', importJsonAvisos.totalCargadas],
        ['Manzanas no encontradas en el padrón actual', importJsonAvisos.noEncontradas.length],
    ];
    const wsResumen = window.XLSX.utils.aoa_to_sheet(wsResumenData);
    wsResumen['!cols'] = [{ wch: 40 }, { wch: 14 }];
    if (wsResumen['A1']) wsResumen['A1'].s = { font: { bold: true, sz: 14 } };
    window.XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

    const hojaNoEnc = [['Tipo de Casilla', 'Rol', 'Sección', 'Localidad', 'Manzana'],
        ...importJsonAvisos.noEncontradas.map(m => [String(m.tipo), m.rol, f4(m.seccion), f4(m.localidad), f4(m.manzana)])];
    const wsNoEnc = window.XLSX.utils.aoa_to_sheet(hojaNoEnc);
    wsNoEnc['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
    for (let c = 0; c < 5; c++) { const addr = window.XLSX.utils.encode_cell({ r: 0, c }); if (wsNoEnc[addr]) wsNoEnc[addr].s = estiloHeaderImp; }
    for (let r = 1; r < hojaNoEnc.length; r++) { for (let c = 0; c < 5; c++) { const addr = window.XLSX.utils.encode_cell({ r, c }); if (wsNoEnc[addr]) wsNoEnc[addr].s = { fill: { patternType: 'solid', fgColor: { rgb: 'DDD4CE' } }, alignment: { horizontal: 'center' } }; } }
    window.XLSX.utils.book_append_sheet(wb, wsNoEnc, 'Manzanas No Encontradas');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Aviso_Importacion_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  // Remanente de la básica de cada sección (lo que no atienden sus extraordinarias proyectadas) y
  // asignaciones de secciones de menos de 100 a otra sección. Se resuelve aquí una sola vez y todo lo
  // demás (Listado, Resumen y su PDF, Proyección Oficial, QGIS, folios, equipamiento, ubicación)
  // toma el resultado de consolidadoB_C.
  const remanentesBasica = useMemo(() => {
    const remanentes = {};
    if (rawElectoralData.length === 0) return { remanentes, asignadaA: {}, recibeDe: {}, invalidas: [] };
    const padronPorSec = {}; const listaPorSec = {};
    rawElectoralData.forEach(mz => {
      const s = String(mz.seccion);
      padronPorSec[s] = (padronPorSec[s] || 0) + (parseInt(mz.padron) || 0);
      listaPorSec[s] = (listaPorSec[s] || 0) + (parseInt(mz.lista) || 0);
    });
    const consumedPad = {}; const consumedLis = {};
    casillasGlobales.forEach(c => {
      [c.sede, ...(c.alimentadoras || [])].forEach(m => {
        if (!m || String(c.tipo).startsWith('S')) return;
        const s = String(m.seccion);
        consumedPad[s] = (consumedPad[s] || 0) + (parseInt(m.padron) || 0);
        consumedLis[s] = (consumedLis[s] || 0) + (parseInt(m.lista) || 0);
      });
    });
    sections.forEach(sec => {
      remanentes[normalizarClave(sec)] = {
        sec,
        pad: Math.max(0, (padronPorSec[sec] || 0) - (consumedPad[sec] || 0)),
        lis: Math.max(0, (listaPorSec[sec] || 0) - (consumedLis[sec] || 0)),
        tieneExtra: casillasGlobales.some(c => String(c.sede?.seccion) === sec && !String(c.tipo).startsWith('S') && extraTieneElectores(c)),
      };
    });
    return { remanentes, ...resolverAsignacionesMenos100(seccionesAsignadas, remanentes) };
  }, [rawElectoralData, casillasGlobales, sections, seccionesAsignadas]);

  const seccionesSinBasica = useMemo(() => {
    const { remanentes, asignadaA } = remanentesBasica;
    return Object.entries(remanentes)
      .filter(([k, r]) => r.tieneExtra && !asignadaA[k] && r.pad === 0 && r.lis === 0 && !((remanentesBasica.recibeDe[k] || []).length))
      .map(([, r]) => r.sec)
      .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  }, [remanentesBasica]);

  const consolidadoB_C = useMemo(() => {
    if (rawElectoralData.length === 0) return [];
    const { remanentes, asignadaA, recibeDe } = remanentesBasica;
    return sections.map(sec => {
      const k = normalizarClave(sec);
      const r = remanentes[k];
      // Sección asignada a otra: no se proyecta aquí; su padrón y lista se suman en la que recibe.
      if (asignadaA[k]) {
        return {
          seccion: sec, padronRestante: 0, listaRestante: 0, padronPropio: r.pad, listaPropia: r.lis,
          nomenclaturaPadron: 'NO INSTALA', nomenclaturaLista: 'NO INSTALA', countPadron: 0, countLista: 0,
          distPadron: [{ nombre: 'NO INSTALA', valor: 0 }], distLista: [{ nombre: 'NO INSTALA', valor: 0 }],
          variacion: false, asignadaA: remanentes[asignadaA[k]].sec, recibeDe: [], padronRecibido: 0, listaRecibida: 0,
        };
      }
      const recibidas = (recibeDe[k] || []).map(o => remanentes[o]);
      const padronRecibido = recibidas.reduce((t, x) => t + x.pad, 0);
      const listaRecibida = recibidas.reduce((t, x) => t + x.lis, 0);
      const remPad = r.pad + padronRecibido; const remLis = r.lis + listaRecibida;

      let countPadron = 0; let countLista = 0;
      let nomPadron = ""; let distPadron = []; let nomLista = ""; let distLista = [];

      const tieneExtraordinaria = r.tieneExtra;

      if (!tieneExtraordinaria && ((remPad > 0 && remPad < 100) || (remLis > 0 && remLis < 100))) {
        nomPadron = "NO INSTALA"; nomLista = "NO INSTALA";
        distPadron = [{ nombre: 'NO INSTALA', valor: remPad }]; distLista = [{ nombre: 'NO INSTALA', valor: remLis }];
      } else {
        if (remPad > 0) {
          countPadron = Math.ceil(remPad / BOOTH_LIMIT) || 1;
          const mesas = []; for(let i=0; i<countPadron; i++) mesas.push(i===0 ? 'B' : `C${i}`);
          nomPadron = mesas.join(', '); distPadron = obtenerDistribucionArray(remPad, mesas);
        }
        if (remLis > 0) {
          countLista = Math.ceil(remLis / BOOTH_LIMIT) || 1;
          const mesas = []; for(let i=0; i<countLista; i++) mesas.push(i===0 ? 'B' : `C${i}`);
          // La lista recibida de secciones asignadas (menos de 100) va completa a la básica, no a las contiguas.
          nomLista = mesas.join(', '); distLista = obtenerDistribucionArray(remLis - listaRecibida, mesas);
          if (listaRecibida) distLista[0].valor += listaRecibida;
        }
      }
      
      return {
        seccion: sec, padronRestante: remPad, listaRestante: remLis,
        nomenclaturaPadron: nomPadron, nomenclaturaLista: nomLista, countPadron, countLista, distPadron, distLista, variacion: countPadron !== countLista,
        asignadaA: null, recibeDe: recibidas.map(x => x.sec), padronRecibido, listaRecibida,
      };
    });
  }, [rawElectoralData, sections, remanentesBasica]);

  const filasConsolidadoFinal = useMemo(() => {
    const res = [];
    consolidadoB_C.forEach(row => {
      const mzsDeEstaSeccion = rawElectoralData.filter(m => String(m.seccion) === String(row.seccion));
      const fed = mzsDeEstaSeccion.length > 0 ? String(mzsDeEstaSeccion[0].federal) : "N/A";
      const loc = mzsDeEstaSeccion.length > 0 ? String(mzsDeEstaSeccion[0].local) : "N/A";
      const mun = mzsDeEstaSeccion.length > 0 && mzsDeEstaSeccion[0].municipio ? String(mzsDeEstaSeccion[0].municipio).trim().padStart(3, '0') : "000";

      if (row.countPadron > 0 || row.countLista > 0 || row.padronRestante > 0 || row.listaRestante > 0 || row.asignadaA) {
        res.push({ fed, loc, mun, seccion: row.seccion, categoria: 'BASICA', asignadaA: row.asignadaA || null, recibeDe: row.recibeDe || [], padronRecibido: row.padronRecibido || 0, listaRecibida: row.listaRecibida || 0, nomenclaturaPadron: row.nomenclaturaPadron, nomenclaturaLista: row.nomenclaturaLista, distPadron: row.distPadron, distLista: row.distLista, padronRef: row.padronRestante, listaRef: row.listaRestante, countPadron: row.countPadron, countLista: row.countLista, variacion: row.variacion });
      }
      sortedCasillasGlobales.filter(c => String(c.sede?.seccion) === String(row.seccion)).forEach(c => {
        const stats = calcularProyeccion(c);
        const isEspecial = String(c.tipo).startsWith('S');
        res.push({ fed, loc, mun, seccion: row.seccion, categoria: isEspecial ? 'ESPECIAL' : 'EXTRAORDINARIA', nomenclaturaPadron: stats.mesasDetallePadron?.join(', '), nomenclaturaLista: stats.mesasDetalleLista?.join(', '), distPadron: stats.distPadron, distLista: stats.distLista, padronRef: stats.total, listaRef: stats.totalLista, countPadron: stats.totalMesasPadron, countLista: stats.totalMesasLista, variacion: stats.variacion });
      });
    });
    return res;
  }, [consolidadoB_C, sortedCasillasGlobales, rawElectoralData]);

  const municipiosDelDistrito = useMemo(() => {
    const codigos = [...new Set(rawElectoralData.map(m => String(m.municipio).trim()).filter(Boolean))];
    const casillasPorMunicipio = {};
    filasConsolidadoFinal.forEach(row => {
      const numCasillas = Math.max(Number(row.countPadron) || 0, Number(row.countLista) || 0);
      if (numCasillas <= 0) return;
      const codigoNorm = String(Number(row.mun));
      casillasPorMunicipio[codigoNorm] = (casillasPorMunicipio[codigoNorm] || 0) + numCasillas;
    });
    const totalCasillas = Object.values(casillasPorMunicipio).reduce((s, n) => s + n, 0);
    return codigos
      .map(cod => {
        const codigoNorm = String(Number(cod));
        const casillas = casillasPorMunicipio[codigoNorm] || 0;
        return {
          codigo: codigoNorm,
          nombre: MUNICIPIOS_MEXICO[codigoNorm] || `MUNICIPIO ${cod}`,
          casillas,
          porcentaje: totalCasillas > 0 ? (casillas / totalCasillas) * 100 : 0,
        };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [rawElectoralData, filasConsolidadoFinal]);

  // Padrón/Lista por casilla individual (para la plantilla de Ubicación), usando la misma
  // distribución por mesa (distPadron/distLista) que ya calcula el consolidado de Proyección.
  const datosMesaPorClave = useMemo(() => {
      const mapaPadron = new Map();
      const mapaLista = new Map();
      filasConsolidadoFinal.forEach(row => {
          (row.distPadron || []).forEach(item => { if (item.nombre !== 'NO INSTALA') mapaPadron.set(claveCasillaUbicacion(row.seccion, item.nombre), item.valor); });
          (row.distLista || []).forEach(item => { if (item.nombre !== 'NO INSTALA') mapaLista.set(claveCasillaUbicacion(row.seccion, item.nombre), item.valor); });
      });
      return { mapaPadron, mapaLista };
  }, [filasConsolidadoFinal]);

  const casillasParaFolios = useMemo(() => {
    // Los folios de boletas se calculan SIEMPRE con Lista Nominal, nunca con Padrón,
    // sin importar el toggle Padrón/Lista que usa el módulo de Equipamiento.
    const lista = [];
    filasConsolidadoFinal.forEach(row => {
        if (row.asignadaA) return;
        const dist = row.distLista;
        (dist || []).forEach((item) => {
            const esNoInstala = item.nombre === 'NO INSTALA';
            if (esNoInstala && row.categoria === 'EXTRAORDINARIA') return;
            const esEspecial = row.categoria === 'ESPECIAL';
            lista.push({
                id: `${row.seccion}-${row.categoria}-${item.nombre}`,
                municipio: row.mun,
                seccion: row.seccion,
                categoria: esNoInstala ? 'BASICA' : row.categoria,
                nombreCasilla: esNoInstala ? 'BÁSICA' : formatearNombreFolio(row.categoria, item.nombre),
                codigoCorto: esNoInstala ? 'B' : item.nombre,
                ciudadanos: esEspecial ? 1000 : (Number(item.valor) || 0),
            });
        });
    });
    return lista;
  }, [filasConsolidadoFinal]);

  const filasFolios = useMemo(() => {
    let folioActual = parseInt(folioConfig.folioInicial) || 1;
    const rppNac = parseInt(folioConfig.boletasRppNacionales) || 0;
    const rppLoc = parseInt(folioConfig.boletasRppLocales) || 0;
    const ci = parseInt(folioConfig.boletasCandidaturaIndependiente) || 0;
    return casillasParaFolios.map(c => {
        const totalBoletas = c.ciudadanos + rppNac + rppLoc + ci;
        const folioInicial = folioActual;
        const folioFinal = folioActual + totalBoletas - 1;
        folioActual = folioFinal + 1;
        return { ...c, boletasRppNacionales: rppNac, boletasRppLocales: rppLoc, boletasCandidaturaIndependiente: ci, totalBoletas, folioInicial, folioFinal };
    });
  }, [casillasParaFolios, folioConfig]);

  const totalesFolios = useMemo(() => {
    const totalSecciones = new Set(filasFolios.map(f => f.seccion)).size;
    const totalCasillas = filasFolios.length;
    const totalCiudadanos = filasFolios.reduce((s, f) => s + f.ciudadanos, 0);
    const totalBoletas = filasFolios.reduce((s, f) => s + f.totalBoletas, 0);
    const folioFinalDistrito = filasFolios.length > 0 ? filasFolios[filasFolios.length - 1].folioFinal : 0;
    return { totalSecciones, totalCasillas, totalCiudadanos, totalBoletas, folioFinalDistrito };
  }, [filasFolios]);

  const exportarFoliosExcel = () => {
    if (!window.XLSX) return;
    const rows = [];
    rows.push([`Entidad: (15) MEXICO`]);
    rows.push([`Distrito: ${distritoInfo.numero}${cabeceraDistrital ? ' ' + cabeceraDistrital : ''}`]);
    rows.push([]);
    rows.push(['MUNICIPIO', 'SECCIÓN', 'CASILLA', 'TOTAL DE CIUDADANOS', 'Boletas RPP Nacionales', 'Boletas RPP Locales', 'Candidatura independiente', 'TOTAL DE BOLETAS', 'FOLIO INICIAL', 'FOLIO FINAL', 'OBSERVACIONES (INDIQUE SI ALGUNA BOLETA TIENE UN FOLIO DUPLICADO, O  ESTÁ DAÑADA, ASÍ COMO EL FOLIO DE LA MISMA)']);
    rows.push([]);
    const dataStartRow = rows.length;
    const primeraFilaDatos = dataStartRow + 1;
    const ultimaFilaDatos = dataStartRow + filasFolios.length;
    filasFolios.forEach((f, idx) => {
        const rowNum = dataStartRow + idx + 1;
        const totalBoletasFormula = { t: 'n', f: `D${rowNum}+E${rowNum}+F${rowNum}+G${rowNum}` };
        const folioInicialFormula = idx === 0
            ? { t: 'str', f: `TEXT(${parseInt(folioConfig.folioInicial) || 1},"0000000")` }
            : { t: 'str', f: `TEXT(J${rowNum - 1}+1,"0000000")` };
        const folioFinalFormula = { t: 'str', f: `TEXT(H${rowNum}+I${rowNum}-1,"0000000")` };
        rows.push([f.municipio, f4(f.seccion), f.nombreCasilla, f.ciudadanos, f.boletasRppNacionales, f.boletasRppLocales, f.boletasCandidaturaIndependiente, totalBoletasFormula, folioInicialFormula, folioFinalFormula, '']);
    });
    rows.push([
        'Totales', totalesFolios.totalSecciones, totalesFolios.totalCasillas,
        { t: 'n', f: `SUM(D${primeraFilaDatos}:D${ultimaFilaDatos})` }, '', '', '',
        { t: 'n', f: `SUM(H${primeraFilaDatos}:H${ultimaFilaDatos})` }, '', ''
    ]);

    const ws = window.XLSX.utils.aoa_to_sheet(rows);

    // Anchos de columna y alto del encabezado, para parecerse al Excel de referencia
    ws['!cols'] = [
        { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 44 }
    ];
    ws['!rows'] = { 3: { hpt: 40 } };

    const FUENTE = 'Arial';

    if (ws['A1']) ws['A1'].s = { font: { name: FUENTE, sz: 11, bold: true } };
    if (ws['A2']) ws['A2'].s = { font: { name: FUENTE, sz: 11, bold: true } };

    // Todo el estilo de cada celda (número, alineación, color) se arma en UN solo objeto
    // y se asigna una sola vez por celda, para evitar que una asignación posterior pise a otra.
    const columnasNumericas = ['D', 'E', 'F', 'G', 'H'];
    const columnasEspecialAmarillo = ['A', 'B', 'C', 'D'];
    filasFolios.forEach((f, idx) => {
        const r = dataStartRow + idx;
        const esEspecial = f.categoria === 'ESPECIAL';
        ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].forEach(col => {
            const cell = ws[`${col}${r + 1}`];
            if (!cell) return;
            const estilo = { font: { name: FUENTE, sz: 9 }, alignment: { horizontal: 'center' } };
            if (columnasNumericas.includes(col)) estilo.numFmt = '#,##0';
            if (esEspecial && columnasEspecialAmarillo.includes(col)) estilo.fill = { patternType: 'solid', fgColor: { rgb: 'FFFF00' } };
            cell.s = estilo;
        });
    });

    const totalesRowIdx = dataStartRow + filasFolios.length;
    const filaTotal = totalesRowIdx + 1;
    const estiloTotalRosa = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { name: FUENTE, sz: 9, color: { rgb: 'FFFFFF' }, bold: true }, alignment: { horizontal: 'center' } };
    ['A', 'B', 'C', 'D'].forEach(col => { if (ws[`${col}${filaTotal}`]) ws[`${col}${filaTotal}`].s = estiloTotalRosa; });
    if (ws[`H${filaTotal}`]) ws[`H${filaTotal}`].s = { numFmt: '#,##0', font: { name: FUENTE, sz: 9 }, alignment: { horizontal: 'center' } };

    const headerStyleBase = { font: { name: FUENTE, sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const headerRosa = { ...headerStyleBase, fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { ...headerStyleBase.font, color: { rgb: 'FFFFFF' } } };
    const headerRppNacional = { ...headerStyleBase, fill: { patternType: 'solid', fgColor: { rgb: '828A91' } }, font: { ...headerStyleBase.font, color: { rgb: '000000' } } };
    const headerRppLocal = { ...headerStyleBase, fill: { patternType: 'solid', fgColor: { rgb: '6FC5E6' } } };
    const headerCandIndep = { ...headerStyleBase, fill: { patternType: 'solid', fgColor: { rgb: 'C5C9CC' } } };
    const headerStylesPorCol = { A: headerRosa, B: headerRosa, C: headerRosa, D: headerRosa, E: headerRppNacional, F: headerRppLocal, G: headerCandIndep, H: headerRosa, I: headerRosa, J: headerRosa, K: headerRosa };
    Object.entries(headerStylesPorCol).forEach(([col, estilo]) => {
        const cell = ws[`${col}4`];
        if (cell) cell.s = estilo;
    });

    const wb = window.XLSX.utils.book_new();
    const nombreHojaFolios = String(distritoInfo.numero || 'Distrito');
    window.XLSX.utils.book_append_sheet(wb, ws, nombreHojaFolios);

    // Segunda hoja: mismo folio de Diputaciones Federales, en el formato "ID Paquete" que se
    // usa para etiquetar los paquetes electorales. Cantidad y folios se toman en vivo de la
    // hoja de Folios (columnas H/I/J de cada fila) para que nunca se puedan desincronizar.
    const rowsPlantilla = [['ID PAQUETE', 'ELECCION', 'CANTIDAD', 'FOLIO INICIAL', 'FOLIO FINAL']];
    filasFolios.forEach((f, idx) => {
        const filaHojaFolios = dataStartRow + idx + 1;
        rowsPlantilla.push([
            `${f4(f.seccion)} ${f.codigoCorto}`,
            'Diputaciones Federales',
            { t: 'n', f: `'${nombreHojaFolios}'!H${filaHojaFolios}` },
            { t: 'str', f: `'${nombreHojaFolios}'!I${filaHojaFolios}` },
            { t: 'str', f: `'${nombreHojaFolios}'!J${filaHojaFolios}` },
        ]);
    });
    const wsPlantilla = window.XLSX.utils.aoa_to_sheet(rowsPlantilla);
    wsPlantilla['!cols'] = [{ wch: 14 }, { wch: 22 }, { wch: 12 }, { wch: 14 }, { wch: 14 }];
    const headerPlantilla = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { name: FUENTE, sz: 10, bold: true, color: { rgb: 'FFFFFF' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    ['A', 'B', 'C', 'D', 'E'].forEach(col => { const cell = wsPlantilla[`${col}1`]; if (cell) cell.s = headerPlantilla; });
    filasFolios.forEach((f, idx) => {
        const r = idx + 2;
        ['A', 'B', 'C', 'D', 'E'].forEach(col => {
            const cell = wsPlantilla[`${col}${r}`];
            if (!cell) return;
            const estilo = { font: { name: FUENTE, sz: 9 }, alignment: { horizontal: 'center' } };
            if (col === 'C') estilo.numFmt = '#,##0';
            if (f.categoria === 'ESPECIAL') estilo.fill = { patternType: 'solid', fgColor: { rgb: 'FFFF00' } };
            cell.s = estilo;
        });
    });
    window.XLSX.utils.book_append_sheet(wb, wsPlantilla, 'Plantilla Boletas');

    window.XLSX.writeFile(aplicarFuenteInstitucional(wb), `Asignacion_Folios_Distrito_${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`, { cellStyles: true });
  };

  const seccionesAgrupadas = useMemo(() => {
    const grupos = {};
    filasConsolidadoFinal.forEach(row => {
        if (!grupos[row.seccion]) grupos[row.seccion] = [];
        grupos[row.seccion].push(row);
    });
    return Object.entries(grupos).map(([seccion, rows]) => ({
        seccion,
        rows,
        totalPadron: rows.reduce((sum, r) => sum + Number(r.countPadron), 0),
        totalLista: rows.reduce((sum, r) => sum + Number(r.countLista), 0),
        tieneVariacion: rows.some(r => r.variacion),
        tieneNoInstala: rows.some(r => r.distPadron.some(d => d.nombre === 'NO INSTALA') || r.distLista.some(d => d.nombre === 'NO INSTALA')),
        tieneMenos100: rows.some(r => r.categoria !== 'ESPECIAL' && (Number(r.padronRef) < 100 || Number(r.listaRef) < 100)),
        tieneCercaCorte750: rows.some(r => r.categoria !== 'ESPECIAL' && (estaCercaDelCorte750(r.padronRef) || estaCercaDelCorte750(r.listaRef))),
        margenMinCorte750: margenMinCorte750(...rows.filter(r => r.categoria !== 'ESPECIAL').flatMap(r => [r.padronRef, r.listaRef])),
        categorias: [...new Set(rows.map(r => r.categoria))],
    }));
  }, [filasConsolidadoFinal]);

  // Compara, sección por sección, cuántas casillas trae un listado importado (el número real
  // de filas/mesas del documento) contra cuántas calcula el sistema con su propia proyección
  // (Padrón y Lista). Se calcula una sola vez al momento de importar, como foto de esa carga.
  const generarReporteDiferenciaProyeccion = (filasImportadas) => {
      const realPorSeccion = {};
      filasImportadas.forEach(f => {
          const sec = f4(f.seccion);
          realPorSeccion[sec] = (realPorSeccion[sec] || 0) + 1;
      });
      const proyectadoPorSeccion = {};
      seccionesAgrupadas.forEach(g => {
          proyectadoPorSeccion[f4(g.seccion)] = { padron: g.totalPadron, lista: g.totalLista };
      });
      const todasLasSecciones = new Set([...Object.keys(realPorSeccion), ...Object.keys(proyectadoPorSeccion)]);
      const filas = [...todasLasSecciones].sort().map(sec => {
          const real = realPorSeccion[sec] || 0;
          const proy = proyectadoPorSeccion[sec] || { padron: 0, lista: 0 };
          return { seccion: sec, real, proyectadoPadron: proy.padron, proyectadoLista: proy.lista, difPadron: real - proy.padron, difLista: real - proy.lista };
      });
      const totales = filas.reduce((acc, r) => ({
          real: acc.real + r.real,
          proyectadoPadron: acc.proyectadoPadron + r.proyectadoPadron,
          proyectadoLista: acc.proyectadoLista + r.proyectadoLista,
      }), { real: 0, proyectadoPadron: 0, proyectadoLista: 0 });
      return { filas, totales, seccionesConDiferencia: filas.filter(r => r.difPadron !== 0 || r.difLista !== 0).length };
  };

  const seccionesFiltradas = useMemo(() => {
    const q = busquedaProyeccion.trim().toLowerCase();
    if (!q) return seccionesAgrupadas;
    return seccionesAgrupadas
        .map(grupo => {
            const seccionMatch = String(grupo.seccion).toLowerCase().includes(q);
            if (seccionMatch) return grupo;
            const rowsMatch = grupo.rows.filter(r =>
                String(r.nomenclaturaPadron || '').toLowerCase().includes(q) ||
                String(r.nomenclaturaLista || '').toLowerCase().includes(q) ||
                String(r.categoria || '').toLowerCase().includes(q)
            );
            return rowsMatch.length > 0 ? { ...grupo, rows: rowsMatch } : null;
        })
        .filter(Boolean);
  }, [seccionesAgrupadas, busquedaProyeccion]);

  const countVariacion = useMemo(() => seccionesAgrupadas.filter(g => g.tieneVariacion).length, [seccionesAgrupadas]);
  const countMenos100 = useMemo(() => seccionesAgrupadas.filter(g => g.tieneMenos100).length, [seccionesAgrupadas]);
  const countCercaCorte750 = useMemo(() => seccionesAgrupadas.filter(g => g.tieneCercaCorte750).length, [seccionesAgrupadas]);
  const hayManzanas = useMemo(() => rawElectoralData.some(m => m.manzana !== ""), [rawElectoralData]);

  // Filas individuales (una por casilla/categoría) con al menos una observación: Variación, Menos de 100 o Cerca del Corte de 750.
  // Se reutiliza tanto en el Reporte de Observaciones (Excel) como en el Informe Ejecutivo (PDF).
  const filasObservadas = useMemo(() => {
    const filas = [];
    seccionesAgrupadas.forEach(grupo => {
      grupo.rows.forEach(row => {
        const esVariacion = !!row.variacion;
        const esMenos100 = row.categoria !== 'ESPECIAL' && (Number(row.padronRef) < 100 || Number(row.listaRef) < 100);
        const esCercaCorte750 = row.categoria !== 'ESPECIAL' && (estaCercaDelCorte750(row.padronRef) || estaCercaDelCorte750(row.listaRef));
        if (!esVariacion && !esMenos100 && !esCercaCorte750) return;
        // Margen al corte: el más cercano entre padrón y lista (faltan para abrir / sobran para quitar casilla).
        const margen750 = esCercaCorte750 ? margenMinCorte750(row.padronRef, row.listaRef) : null;
        const distanciaCorte750 = margen750 ? margen750.electores : null;
        const textoMargen750 = textoMargenCorte750(margen750);
        const nivelRiesgo750 = nivelRiesgoCorte750(distanciaCorte750);
        const observaciones = [];
        if (esVariacion) observaciones.push('VARIACIÓN PADRÓN/LISTA');
        if (esMenos100) observaciones.push('MENOS DE 100');
        const remDe = (sec) => remanentesBasica.remanentes[normalizarClave(sec)] || { pad: 0, lis: 0 };
        const cifras = (sec) => `${Number(remDe(sec).pad).toLocaleString('es-MX')} DE PADRÓN Y ${Number(remDe(sec).lis).toLocaleString('es-MX')} DE LISTA`;
        if (row.asignadaA) observaciones.push(`PADRÓN ASIGNADO A LA SECCIÓN ${f4(row.asignadaA)} (${cifras(row.seccion)})`);
        if (row.recibeDe && row.recibeDe.length) observaciones.push(`SE LE SUMAN ${row.recibeDe.map(o => `${cifras(o)} DE LA SECCIÓN ${f4(o)}`).join('; ')} (MENOS DE 100)`);
        if (esCercaCorte750) observaciones.push(`CERCA DEL CORTE DE 750 (${textoMargen750.toUpperCase()}, RIESGO ${nivelRiesgo750})`);
        filas.push({
          seccion: row.seccion, fed: row.fed, loc: row.loc, mun: row.mun, categoria: row.categoria,
          nomenclaturaPadron: row.nomenclaturaPadron, nomenclaturaLista: row.nomenclaturaLista,
          padronRef: row.padronRef, listaRef: row.listaRef,
          esVariacion, esMenos100, esCercaCorte750, distanciaCorte750, textoMargen750, nivelRiesgo750,
          observaciones: observaciones.join(' · ')
        });
      });
    });
    filas.sort((a, b) => Number(a.seccion) - Number(b.seccion));
    return filas;
  }, [seccionesAgrupadas, remanentesBasica]);

  const seccionesMostradas = useMemo(() => {
      if (!filtroAlerta) return seccionesFiltradas;
      if (filtroAlerta === 'variacion') return seccionesFiltradas.filter(g => g.tieneVariacion);
      if (filtroAlerta === 'menos100') return seccionesFiltradas.filter(g => g.tieneMenos100);
      if (filtroAlerta === 'cerca750') return seccionesFiltradas.filter(g => g.tieneCercaCorte750);
      return seccionesFiltradas;
  }, [seccionesFiltradas, filtroAlerta]);

  const desgloseTiposCasilla = useMemo(() => {
      let basicas = 0; let contiguas = 0; let extraordinarias = 0; let extraordinariasContiguas = 0; let especiales = 0;
      consolidadoB_C.forEach(r => {
          if (r.countPadron > 0) { basicas += 1; contiguas += (r.countPadron - 1); }
      });
      casillasGlobales.forEach(c => {
          const st = calcularProyeccion(c);
          if (String(c.tipo).startsWith('S')) especiales += st.totalMesasPadron;
          else if (st.totalMesasPadron > 0) { extraordinarias += 1; extraordinariasContiguas += (st.totalMesasPadron - 1); }
      });
      return { basicas, contiguas, extraordinarias, extraordinariasContiguas, especiales };
  }, [consolidadoB_C, casillasGlobales]);

  // Extrae del Listado de Ubicación de Casillas real del proceso 2023-2024 (archivo aparte,
  // descargado del propio sistema del INE de ese proceso — no tiene relación con el Listado que
  // se importa para asignar domicilios de este proceso) solo los datos CRUDOS e inmutables: el
  // conteo por tipo de casilla y qué secciones tenía. Se procesan todas las filas del archivo,
  // sin filtrar contra la proyección actual, para poder detectar tanto secciones nuevas como
  // desaparecidas más abajo. No incluye nada de "hoy" — eso se calcula en vivo en el useMemo
  // comparativo2024, para que se actualice solo si la proyección cambia después.
  const generarComparativo2024Base = (filasImportadas) => {
      const conteo2024 = { basicas: 0, contiguas: 0, extraordinarias: 0, extraordinariasContiguas: 0, especiales: 0 };
      const secciones2024 = new Set();
      const codigosNoReconocidos = new Set();
      // Conteo por sección [básicas, contiguas, extraordinarias, extra. contiguas, especiales] para el
      // reporte de secciones que aumentan casillas.
      const porSeccion = {};
      const ORDEN = { BASICA: 0, CONTIGUA: 1, EXTRAORDINARIA: 2, EXTRAORDINARIA_CONTIGUA: 3, ESPECIAL: 4 };
      filasImportadas.forEach(f => {
          secciones2024.add(f4(f.seccion));
          const cat = clasificarCategoriaCasillaINE(f.casillaCodigo);
          if (cat in ORDEN) (porSeccion[f4(f.seccion)] = porSeccion[f4(f.seccion)] || [0, 0, 0, 0, 0])[ORDEN[cat]] += 1;
          if (cat === 'BASICA') conteo2024.basicas += 1;
          else if (cat === 'CONTIGUA') conteo2024.contiguas += 1;
          else if (cat === 'EXTRAORDINARIA') conteo2024.extraordinarias += 1;
          else if (cat === 'EXTRAORDINARIA_CONTIGUA') conteo2024.extraordinariasContiguas += 1;
          else if (cat === 'ESPECIAL') conteo2024.especiales += 1;
          // Código que no coincide con ningún patrón conocido (B, C#, E#, E#C#, S#): no se puede
          // clasificar, así que no entra a ningún contador — se avisa para que no quede escondido.
          else codigosNoReconocidos.add(`Sección ${f4(f.seccion)}: "${f.casillaCodigo}"`);
      });
      return {
          fechaCargaSUC: new Date().toISOString(),
          conteo2024,
          secciones2024: [...secciones2024].sort(),
          codigosNoReconocidos: [...codigosNoReconocidos].sort(),
          porSeccion,
      };
  };

  // Comparativo vs 2023-2024 recalculado en vivo: combina los datos crudos guardados de 2024
  // (comparativo2024Base, que solo cambia si se vuelve a cargar el SUC) con la proyección ACTUAL
  // (desgloseTiposCasilla, seccionesAgrupadas). Así, si mañana cambia un corte de padrón y sube o
  // baja el número de casillas proyectadas, este comparativo se actualiza solo, sin necesidad de
  // volver a subir el archivo 2024.
  const filasBase2024 = useMemo(() => (base2024?.filas || []).map(f => ({ seccion: f.s, casillaCodigo: f.c, domicilio: f.d || '', ubicacion: f.u || '', referencia: f.r || '', tipoDomicilio: f.t || '', nombrePropietario: f.p || '' })), [base2024]);
  // Si hay Base 2024 guardada, todo lo que compara contra 2024 sale de ella; si no, de lo que dejó
  // la última carga de "Importar Listado SUC" (distritos que lo cargaron antes de existir la base).
  const comparativo2024BaseEfectiva = useMemo(() => filasBase2024.length
      ? { ...generarComparativo2024Base(filasBase2024), fechaCargaSUC: base2024.cargadoEn, archivo: base2024.archivo, desdeBase2024: true }
      : comparativo2024Base, [filasBase2024, comparativo2024Base]);

  const comparativo2024 = useMemo(() => {
      const comparativo2024Base = comparativo2024BaseEfectiva;
      if (!comparativo2024Base) return null;
      const secciones2024Set = new Set(comparativo2024Base.secciones2024);
      const seccionesActuales = new Set(seccionesAgrupadas.map(g => f4(g.seccion)));
      const seccionesNuevas = [...seccionesActuales].filter(s => !secciones2024Set.has(s)).sort();
      const seccionesDesaparecidas = [...secciones2024Set].filter(s => !seccionesActuales.has(s)).sort();

      const conteoActual = { ...desgloseTiposCasilla };
      const diffs = {};
      Object.keys(conteoActual).forEach(k => { diffs[k] = conteoActual[k] - comparativo2024Base.conteo2024[k]; });

      return {
          fechaCargaSUC: comparativo2024Base.fechaCargaSUC,
          totalSecciones2024: secciones2024Set.size,
          totalSeccionesActual: seccionesActuales.size,
          seccionesNuevas,
          seccionesDesaparecidas,
          conteo2024: comparativo2024Base.conteo2024,
          conteoActual,
          diffs,
          codigosNoReconocidos: comparativo2024Base.codigosNoReconocidos || [],
          archivo: comparativo2024Base.archivo || null,
          desdeBase2024: !!comparativo2024Base.desdeBase2024,
      };
  }, [comparativo2024BaseEfectiva, seccionesAgrupadas, desgloseTiposCasilla]);

  // Casillas por sección: 2024 (Listado SUC cargado) vs 2026 (proyección actual, contando igual que
  // la Proyección Oficial: por casilla, el mayor entre padrón y lista). Si la base del SUC es de antes
  // de guardar el desglose por sección, se usa el total por sección del reporte "Diferencia de
  // Proyección", que sale de la misma carga.
  const comparativoSecciones2024 = useMemo(() => {
    const base = comparativo2024BaseEfectiva?.porSeccion;
    const reales = reporteDiferenciaProyeccion?.filas || [];
    if (!base && !reales.some(r => Number(r.real) > 0)) return null;
    const v24 = {};
    if (base) Object.entries(base).forEach(([s, t]) => { v24[f4(s)] = { total: t.reduce((a, b) => a + b, 0), b: t[0], c: t[1], e: t[2] + t[3], s: t[4] }; });
    else reales.forEach(r => { if (Number(r.real) > 0) v24[f4(r.seccion)] = { total: Number(r.real) }; });
    const v26 = {};
    filasConsolidadoFinal.forEach(r => {
      const s = f4(r.seccion);
      const n = Math.max(Number(r.countPadron) || 0, Number(r.countLista) || 0);
      const x = v26[s] || (v26[s] = { total: 0, b: 0, c: 0, e: 0, s: 0, mun: r.mun, padron: 0, lista: 0, nota: '' });
      if (r.asignadaA) x.nota = `Padrón asignado a la sección ${f4(r.asignadaA)} (menos de 100)`;
      else if (r.recibeDe && r.recibeDe.length) x.nota = `Incluye la sección ${r.recibeDe.map(f4).join(', ')} asignada por menos de 100`;
      x.total += n;
      if (r.categoria === 'BASICA') { if (n > 0) { x.b += 1; x.c += n - 1; } }
      else if (r.categoria === 'EXTRAORDINARIA') x.e += n;
      else x.s += n;
      if (r.categoria !== 'ESPECIAL') { x.padron += Number(r.padronRef) || 0; x.lista += Number(r.listaRef) || 0; }
    });
    const nombreMun = (m) => m ? (MUNICIPIOS_MEXICO[String(Number(m))] || `MUNICIPIO ${m}`) : '';
    const filas = [...new Set([...Object.keys(v24), ...Object.keys(v26)])].map(s => {
      const a = v24[s], b = v26[s];
      const t24 = a ? a.total : 0, t26 = b ? b.total : 0;
      const estado = !a ? 'Sección nueva' : !b ? 'Ya no está en el padrón' : t26 > t24 ? 'Aumentó' : t26 < t24 ? 'Disminuyó' : 'Igual';
      return { seccion: s, mun: b?.mun || '', municipio: nombreMun(b?.mun), a, b, t24, t26, diferencia: t26 - t24, estado, nota: b?.nota || '' };
    }).sort((x, y) => (!x.municipio - !y.municipio) || x.municipio.localeCompare(y.municipio) || x.seccion.localeCompare(y.seccion, undefined, { numeric: true }));
    const aumentaron = filas.filter(f => f.diferencia > 0);
    return { filas, aumentaron, casillasDeMas: aumentaron.reduce((t, f) => t + f.diferencia, 0), conTipos2024: !!base, fechaCargaSUC: comparativo2024BaseEfectiva?.fechaCargaSUC || null, archivo: comparativo2024BaseEfectiva?.archivo || null };
  }, [comparativo2024BaseEfectiva, reporteDiferenciaProyeccion, filasConsolidadoFinal]);

  const exportarAumentosCasillas2024 = () => {
    const cmp = comparativoSecciones2024;
    if (!window.XLSX || !cmp) return;
    const XL = window.XLSX;
    const wb = XL.utils.book_new();
    const fechaSUC = cmp.fechaCargaSUC ? new Date(cmp.fechaCargaSUC).toLocaleDateString('es-MX') : 's/f';
    const titulo = (t) => [[t], [`Distrito ${f4(distritoInfo.numero)} · Casillas 2024: ${cmp.archivo ? `Base 2024 "${cmp.archivo}"` : 'Listado SUC'} cargado el ${fechaSUC} · Casillas 2026: proyección actual${fechaCorte ? ` (corte ${fechaCorte})` : ''}, contando por casilla el mayor entre padrón y lista (igual que la Proyección Oficial)`], []];
    const estiloHeader = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloTotal = { fill: { patternType: 'solid', fgColor: { rgb: 'DDD4CE' } }, font: { bold: true } };
    const estiloAumento = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, font: { bold: true }, alignment: { horizontal: 'center' } };
    const hoja = (nombre, tituloTxt, header, filas, total, colAumento, anchos) => {
      const rows = [...titulo(tituloTxt), header, ...filas, ...(total ? [total] : [])];
      const ws = XL.utils.aoa_to_sheet(rows);
      const h = 3;
      if (ws.A1) ws.A1.s = { font: { bold: true, sz: 13 } };
      header.forEach((_, c) => { const a = XL.utils.encode_cell({ r: h, c }); if (ws[a]) ws[a].s = estiloHeader; });
      if (colAumento != null) filas.forEach((_, i) => { const a = XL.utils.encode_cell({ r: h + 1 + i, c: colAumento }); if (ws[a] && Number(ws[a].v) > 0) ws[a].s = estiloAumento; });
      if (total) header.forEach((_, c) => { const a = XL.utils.encode_cell({ r: h + 1 + filas.length, c }); if (ws[a]) ws[a].s = estiloTotal; });
      ws['!cols'] = anchos.map(w => ({ wch: w }));
      ws['!autofilter'] = { ref: XL.utils.encode_range({ s: { r: h, c: 0 }, e: { r: h + filas.length, c: header.length - 1 } }) };
      XL.utils.book_append_sheet(wb, ws, nombre);
    };
    const tipos = (x) => x ? [x.b ?? '', x.c ?? '', x.e ?? '', x.s ?? ''] : ['', '', '', ''];
    const conTipos = cmp.conTipos2024;
    const sumar = (lista, campo) => lista.reduce((t, f) => t + (Number(f[campo]) || 0), 0);

    // 1) Secciones que aumentaron
    const hAum = ['Municipio', 'Nombre del municipio', 'Sección', 'Casillas 2024', 'Casillas 2026', 'Aumento', 'Padrón 2026', 'Lista 2026',
      ...(conTipos ? ['Básica 2024', 'Contiguas 2024', 'Extraord. 2024', 'Especiales 2024'] : []), 'Básica 2026', 'Contiguas 2026', 'Extraord. 2026', 'Especiales 2026', 'Nota'];
    const fAum = cmp.aumentaron.map(f => [f.mun, f.municipio, f.seccion, f.t24, f.t26, f.diferencia, f.b?.padron ?? '', f.b?.lista ?? '',
      ...(conTipos ? tipos(f.a) : []), ...tipos(f.b), [f.estado === 'Sección nueva' ? 'Sección nueva (no estaba en 2024)' : '', f.nota].filter(Boolean).join(' · ')]);
    hoja('Aumentaron', `Secciones que aumentan su proyección de casillas: 2024 vs 2026 (${cmp.aumentaron.length})`, hAum, fAum,
      ['TOTAL', '', `${cmp.aumentaron.length} secciones`, sumar(cmp.aumentaron, 't24'), sumar(cmp.aumentaron, 't26'), cmp.casillasDeMas], 5,
      [10, 26, 9, 11, 11, 10, 11, 11, ...(conTipos ? [10, 11, 11, 11] : []), 10, 11, 11, 11, 30]);

    // 2) Resumen por municipio
    const porMun = new Map();
    cmp.filas.forEach(f => {
      const k = f.mun || '—';
      const m = porMun.get(k) || { mun: f.mun || '—', nombre: f.municipio || 'Sin municipio en el padrón', secciones: 0, aumentaron: 0, t24: 0, t26: 0, aumento: 0 };
      m.secciones += 1; m.t24 += f.t24; m.t26 += f.t26;
      if (f.diferencia > 0) { m.aumentaron += 1; m.aumento += f.diferencia; }
      porMun.set(k, m);
    });
    const muns = [...porMun.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
    hoja('Por municipio', 'Resumen por municipio', ['Municipio', 'Nombre del municipio', 'Secciones', 'Secciones que aumentaron', 'Casillas 2024', 'Casillas 2026', 'Diferencia total', 'Casillas de más (solo las que aumentaron)'],
      muns.map(m => [m.mun, m.nombre, m.secciones, m.aumentaron, m.t24, m.t26, m.t26 - m.t24, m.aumento]),
      ['TOTAL', '', sumar(muns, 'secciones'), sumar(muns, 'aumentaron'), sumar(muns, 't24'), sumar(muns, 't26'), sumar(muns, 't26') - sumar(muns, 't24'), sumar(muns, 'aumento')], 3,
      [10, 26, 10, 14, 12, 12, 12, 20]);

    // 3) Todas las secciones
    hoja('Todas las secciones', 'Todas las secciones: 2024 vs 2026', ['Municipio', 'Nombre del municipio', 'Sección', 'Casillas 2024', 'Casillas 2026', 'Diferencia', 'Estado', 'Nota'],
      cmp.filas.map(f => [f.mun, f.municipio, f.seccion, f.t24, f.t26, f.diferencia, f.estado, f.nota]),
      ['TOTAL', '', `${cmp.filas.length} secciones`, sumar(cmp.filas, 't24'), sumar(cmp.filas, 't26'), sumar(cmp.filas, 't26') - sumar(cmp.filas, 't24'), '', ''], 5,
      [10, 26, 9, 12, 12, 11, 24, 44]);

    XL.writeFile(aplicarFuenteInstitucional(wb), `Secciones_que_aumentan_casillas_2024_vs_2026_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  const totalCasillasDistrito = useMemo(() => {
    let bcPadron = 0; let bcLista = 0;
    consolidadoB_C.forEach(r => { bcPadron += r.countPadron; bcLista += r.countLista; });
    
    let exPadron = 0; let exLista = 0; let espPadron = 0; let espLista = 0;
    casillasGlobales.forEach(c => { 
      const st = calcularProyeccion(c); 
      if (String(c.tipo).startsWith('S')) {
          espPadron += st.totalMesasPadron; espLista += st.totalMesasLista;
      } else {
          exPadron += st.totalMesasPadron; exLista += st.totalMesasLista;
      }
    });
    
    const totalPadron = bcPadron + exPadron + espPadron;
    const totalLista = bcLista + exLista + espLista;
    return { totalPadron, totalLista, bcPadron, bcLista, exPadron, exLista, espPadron, espLista, variacion: totalPadron !== totalLista };
  }, [consolidadoB_C, casillasGlobales]);

  // ===================== VERSIONES DEL ARMADO DE EXTRAORDINARIAS =====================
  // Cada versión es la "foto" COMPLETA de la proyección al momento de guardarla: por cada
  // extraordinaria, sus casillas (nomenclatura y reparto), localidades, manzanas con su padrón y
  // lista; y del distrito, el padrón de ese corte y cuántas casillas de cada tipo salían. Como el
  // padrón nunca se guarda, la foto CONGELA esas cifras: dos versiones guardadas con el mismo
  // padrón cargado salen iguales. Para registrar un corte que ya pasó, la foto se calcula desde el
  // Excel de padrón de ese corte (construirFotoDesdeRefs) sin tocar lo que está cargado en pantalla.
  const armarFotoExtra = (padronRows, extrasVinculadas, numEspeciales) => {
    const n4 = (v) => String(v ?? '').trim().padStart(4, '0');
    const claveMz = (m) => `${n4(m.seccion)}-${n4(m.localidad)}-${n4(m.manzana)}`;
    const nombreLoc = (m) => m.nombreLocalidad || catalogoLocalidades[`${Number(m.municipio)}-${Number(m.localidad)}`] || '';
    const extras = extrasVinculadas.map(c => {
      const st = calcularProyeccion(c);
      const mzs = [c.sede, ...(c.alimentadoras || [])].filter(Boolean);
      const locs = new Map();
      mzs.forEach(m => { const k = n4(m.localidad); if (!locs.has(k)) locs.set(k, { c: k, n: nombreLoc(m) }); });
      return {
        clave: `${n4(c.sede.seccion)}-${String(c.tipo).toUpperCase()}`,
        tipo: String(c.tipo).toUpperCase(),
        seccion: n4(c.sede.seccion),
        municipio: MUNICIPIOS_MEXICO[String(Number(c.sede.municipio))] || '',
        sede: claveMz(c.sede),
        manzanas: mzs.map(claveMz).sort(),
        manzanasDetalle: mzs.map(m => ({ k: claveMz(m), p: parseInt(m.padron) || 0, l: parseInt(m.lista) || 0 })).sort((a, b) => a.k.localeCompare(b.k)),
        localidades: [...locs.values()].sort((a, b) => a.c.localeCompare(b.c)),
        padron: st.total, lista: st.totalLista,
        casillasPadron: st.totalMesasPadron, casillasLista: st.totalMesasLista,
        nomenclaturaPadron: (st.mesasDetallePadron || []).join(', '),
        nomenclaturaLista: (st.mesasDetalleLista || []).join(', '),
        repartoPadron: (st.distPadron || []).map(d => ({ n: d.nombre, v: d.valor })),
        repartoLista: (st.distLista || []).map(d => ({ n: d.nombre, v: d.valor })),
      };
    });

    // Básicas y contiguas con el mismo criterio que consolidadoB_C / desgloseTiposCasilla: lo que
    // le queda a cada sección después de quitarle lo que atienden sus extraordinarias.
    const padSec = {}, lisSec = {}, consPad = {}, consLis = {};
    padronRows.forEach(m => {
      const s = n4(m.seccion);
      padSec[s] = (padSec[s] || 0) + (parseInt(m.padron) || 0);
      lisSec[s] = (lisSec[s] || 0) + (parseInt(m.lista) || 0);
    });
    const seccionesConExtra = new Set();
    extrasVinculadas.forEach(c => {
      if (extraTieneElectores(c)) seccionesConExtra.add(n4(c.sede?.seccion));
      [c.sede, ...(c.alimentadoras || [])].forEach(m => {
        if (!m) return;
        const s = n4(m.seccion);
        consPad[s] = (consPad[s] || 0) + (parseInt(m.padron) || 0);
        consLis[s] = (consLis[s] || 0) + (parseInt(m.lista) || 0);
      });
    });
    let basicasPadron = 0, contiguasPadron = 0, basicasLista = 0, contiguasLista = 0, seccionesNoInstala = 0;
    const remanentesFoto = {};
    Object.keys(padSec).forEach(s => { remanentesFoto[s] = { pad: Math.max(0, padSec[s] - (consPad[s] || 0)), lis: Math.max(0, (lisSec[s] || 0) - (consLis[s] || 0)), tieneExtra: seccionesConExtra.has(s) }; });
    const asignFoto = resolverAsignacionesMenos100(seccionesAsignadas, remanentesFoto);
    Object.keys(padSec).forEach(s => {
      if (asignFoto.asignadaA[s]) { seccionesNoInstala += 1; return; }
      const recibidas = (asignFoto.recibeDe[s] || []).map(o => remanentesFoto[o]);
      const remPad = remanentesFoto[s].pad + recibidas.reduce((t, x) => t + x.pad, 0);
      const remLis = remanentesFoto[s].lis + recibidas.reduce((t, x) => t + x.lis, 0);
      if (!seccionesConExtra.has(s) && ((remPad > 0 && remPad < 100) || (remLis > 0 && remLis < 100))) { seccionesNoInstala += 1; return; }
      if (remPad > 0) { const n = Math.ceil(remPad / BOOTH_LIMIT) || 1; basicasPadron += 1; contiguasPadron += n - 1; }
      if (remLis > 0) { const n = Math.ceil(remLis / BOOTH_LIMIT) || 1; basicasLista += 1; contiguasLista += n - 1; }
    });
    const exPadron = extras.reduce((t, e) => t + e.casillasPadron, 0);
    const exLista = extras.reduce((t, e) => t + e.casillasLista, 0);
    const extrasQueInstalan = extras.filter(e => e.casillasPadron > 0).length;
    return {
      extras,
      resumenDistrito: {
        totalPadron: basicasPadron + contiguasPadron + exPadron + numEspeciales,
        totalLista: basicasLista + contiguasLista + exLista + numEspeciales,
        basicasPadron, contiguasPadron, basicasLista, contiguasLista,
        bcPadron: basicasPadron + contiguasPadron, bcLista: basicasLista + contiguasLista,
        extraordinarias: extrasQueInstalan, exPadron, exLista,
        extraContiguasPadron: exPadron - extrasQueInstalan, extraContiguasLista: exLista - extrasQueInstalan,
        especiales: numEspeciales, seccionesNoInstala,
      },
      padronDistrito: {
        padron: Object.values(padSec).reduce((t, n) => t + n, 0),
        lista: Object.values(lisSec).reduce((t, n) => t + n, 0),
        secciones: Object.keys(padSec).length,
        localidades: new Set(padronRows.map(m => `${Number(m.municipio)}-${Number(m.localidad)}`)).size,
        manzanas: padronRows.length,
      },
    };
  };

  // Liga un armado (referencias sección/localidad/manzana, como las del respaldo JSON) contra un
  // padrón cualquiera. Las manzanas que no existan en ese padrón se cuentan en 0 y se reportan.
  const construirFotoDesdeRefs = (padronRows, refs) => {
    const n4 = (v) => String(v ?? '').trim().padStart(4, '0');
    const mapa = new Map(padronRows.map(m => [`${n4(m.seccion)}|${n4(m.localidad)}|${n4(m.manzana)}`, m]));
    const faltantes = [];
    const buscar = (r, tipo) => {
      const m = mapa.get(`${n4(r.s)}|${n4(r.l)}|${n4(r.m)}`);
      if (m) return m;
      faltantes.push({ tipo, seccion: r.s, localidad: r.l, manzana: r.m });
      return { seccion: r.s, localidad: r.l, manzana: r.m, padron: 0, lista: 0 };
    };
    let especiales = 0;
    const vinculadas = [];
    refs.forEach(c => {
      if (String(c.tipo).toUpperCase().startsWith('S')) { especiales += 1; return; }
      if (!c.sedeRef) return;
      vinculadas.push({ tipo: c.tipo, sede: buscar(c.sedeRef, c.tipo), alimentadoras: (c.alimentadorasRefs || []).map(r => buscar(r, c.tipo)) });
    });
    return { ...armarFotoExtra(padronRows, vinculadas, especiales), faltantes };
  };

  const numEspecialesActual = useMemo(() => casillasGlobales.filter(c => String(c.tipo).toUpperCase().startsWith('S')).length, [casillasGlobales]);
  const fotoExtraActual = useMemo(() => ({
    id: 'actual', nombre: 'Armado actual', fechaCorte,
    ...armarFotoExtra(rawElectoralData, sedesActivas, numEspecialesActual),
  }), [rawElectoralData, sedesActivas, fechaCorte, numEspecialesActual, catalogoLocalidades, seccionesAsignadas]);

  const refsDeArmadoActual = () => casillasGlobales.map(c => (String(c.tipo).toUpperCase().startsWith('S') || !c.sede)
    ? { tipo: c.tipo, sedeRef: null }
    : { tipo: c.tipo, sedeRef: { s: c.sede.seccion, l: c.sede.localidad, m: c.sede.manzana }, alimentadorasRefs: (c.alimentadoras || []).map(a => ({ s: a.seccion, l: a.localidad, m: a.manzana })) });
  const refsDeVersion = (v) => {
    const partir = (k) => { const [s, l, m] = String(k).split('-'); return { s, l, m }; };
    const especiales = v.resumenDistrito?.especiales ?? numEspecialesActual;
    return [
      ...(v.extras || []).map(e => ({ tipo: e.tipo, sedeRef: partir(e.sede), alimentadorasRefs: (e.manzanas || []).filter(k => k !== e.sede).map(partir) })),
      ...Array.from({ length: especiales }, (_, i) => ({ tipo: `S${i + 1}`, sedeRef: null })),
    ];
  };

  const claveLocalVersionesExtra = `proyector_versionesExtra_D${distritoInfo.numero}`;
  // Orden cronológico por fecha de corte (DD/MM/AAAA); si no tiene, por la fecha en que se guardó.
  // Así un corte anterior que se agrega después queda en su lugar (junio antes que julio).
  const claveOrdenVersion = (v) => {
    const m = String(v.fechaCorte || '').match(/(\d{1,2})\D(\d{1,2})\D(\d{2,4})/);
    if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}|${v.creado || ''}`;
    return `${String(v.creado || '').slice(0, 10)}|${v.creado || ''}`;
  };
  const ordenarVersiones = (lista) => [...lista].sort((a, b) => claveOrdenVersion(a).localeCompare(claveOrdenVersion(b)));

  useEffect(() => {
    if (!distritoInfo.numero) { setVersionesExtra([]); return; }
    if (!isCloudEnabled || !db || !user) {
      try { setVersionesExtra(ordenarVersiones(JSON.parse(localStorage.getItem(claveLocalVersionesExtra) || '[]'))); } catch (e) { setVersionesExtra([]); }
      return;
    }
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`, 'versionesExtra');
    const unsubscribe = onSnapshot(colRef, (snap) => {
      setVersionesExtra(ordenarVersiones(snap.docs.map(d => ({ ...d.data(), id: d.id }))));
    }, (err) => console.error('Error leyendo versiones de extraordinarias', err));
    return () => unsubscribe();
  }, [user, distritoInfo.numero]);

  // Al llegar versiones (o cambiar de distrito) se preselecciona "la más reciente vs Actual",
  // que es la comparación que se quiere casi siempre. Si la versión elegida se borró, se reajusta.
  useEffect(() => {
    if (versionesExtra.length === 0) { if (compVersionA) setCompVersionA(''); return; }
    const existe = (id) => id === 'actual' || versionesExtra.some(v => v.id === id);
    if (!compVersionA || !existe(compVersionA)) setCompVersionA(versionesExtra[versionesExtra.length - 1].id);
    if (!existe(compVersionB)) setCompVersionB('actual');
    if (!existe(fichaVersionId)) setFichaVersionId('actual');
  }, [versionesExtra]);

  const nombreVersionSugerido = () => {
    const hoy = new Date();
    const mes = hoy.toLocaleDateString('es-MX', { month: 'long' });
    return `Armado ${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${hoy.getFullYear()}`;
  };

  const persistirVersion = async (version) => {
    const id = `v_${Date.now()}`;
    if (isCloudEnabled && db && user) {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`, 'versionesExtra', id), version);
    } else {
      const lista = ordenarVersiones([...versionesExtra, { ...version, id }]);
      localStorage.setItem(claveLocalVersionesExtra, JSON.stringify(lista));
      setVersionesExtra(lista);
    }
    return id;
  };

  const guardarVersionExtra = async () => {
    const nombre = (modalGuardarVersion.nombre || '').trim() || nombreVersionSugerido();
    const version = {
      // El corte lo escribe el usuario al guardar (viene prellenado con el del padrón cargado).
      nombre, creado: new Date().toISOString(), fechaCorte: (modalGuardarVersion.corte || '').trim(), origen: 'armado',
      extras: fotoExtraActual.extras, resumenDistrito: fotoExtraActual.resumenDistrito, padronDistrito: fotoExtraActual.padronDistrito,
    };
    setModalGuardarVersion(prev => ({ ...prev, guardando: true }));
    try {
      const id = await persistirVersion(version);
      setCompVersionA(id); setCompVersionB('actual');
      setModalGuardarVersion({ isOpen: false, nombre: '', guardando: false });
      setSuccessMessage(`Versión "${nombre}" guardada (${version.extras.length} extraordinarias). Puedes compararla en Proyección → Resumen Distrital.`);
    } catch (err) {
      console.error(err);
      setModalGuardarVersion(prev => ({ ...prev, guardando: false }));
      setErrorMessage('No se pudo guardar la versión en la nube. Revisa tu conexión e intenta de nuevo.');
    }
  };

  const abrirCorteAnterior = () => setModalCorteAnterior({ isOpen: true, nombre: '', corte: '', archivoPadron: null, fuente: 'actual', archivoJson: null, procesando: false, error: '' });

  // Registra un corte que ya pasó: toma el Excel de padrón de ese corte y un armado (el actual, un
  // respaldo .json de ese momento, o el de una versión ya guardada) y calcula su foto completa.
  const guardarCorteAnterior = async () => {
    const m = modalCorteAnterior;
    const fallar = (error) => setModalCorteAnterior(prev => ({ ...prev, procesando: false, error }));
    if (!(m.corte || '').trim()) return fallar('Escribe la fecha de corte de ese padrón (DD/MM/AAAA).');
    if (!m.archivoPadron) return fallar('Selecciona el Excel de padrón de ese corte.');
    if (m.fuente === 'json' && !m.archivoJson) return fallar('Selecciona el archivo de respaldo (.json) del armado.');
    if (!window.XLSX) return fallar('La librería de Excel aún está cargando. Intenta de nuevo.');
    setModalCorteAnterior(prev => ({ ...prev, procesando: true, error: '' }));
    try {
      let padron;
      try { padron = parsearManzanasDeArchivo(await m.archivoPadron.arrayBuffer()); } catch (e) { return fallar('El Excel de padrón no tiene el formato oficial.'); }
      if (padron.length === 0) return fallar('El Excel de padrón no trae manzanas.');
      // Candado: que el padrón sea de este distrito (columna DISTRITO FEDERAL, cuando viene).
      const distritos = {};
      padron.forEach(r => { const d = normalizarDistrito(r.federal); if (d) distritos[d] = (distritos[d] || 0) + 1; });
      const [distritoArchivo] = Object.entries(distritos).sort((a, b) => b[1] - a[1])[0] || [];
      if (distritoArchivo && distritoArchivo !== normalizarDistrito(distritoInfo.numero)) return fallar(`Ese padrón es del distrito ${distritoArchivo} y estás en el distrito ${normalizarDistrito(distritoInfo.numero)}.`);

      let refs, fuenteArmado;
      if (m.fuente === 'actual') { refs = refsDeArmadoActual(); fuenteArmado = 'el armado actual'; }
      else if (m.fuente === 'json') {
        try {
          const cfg = JSON.parse(await m.archivoJson.text());
          refs = cfg.casillas || cfg;
          if (!Array.isArray(refs)) throw new Error('sin casillas');
        } catch (e) { return fallar('El respaldo no es válido (debe ser el .json que descarga el botón Respaldo de la Mesa de Diseño).'); }
        fuenteArmado = `el respaldo ${m.archivoJson.name}`;
      } else {
        const v = versionesExtra.find(x => x.id === m.fuente);
        if (!v) return fallar('No se encontró la versión elegida.');
        refs = refsDeVersion(v); fuenteArmado = `el armado de la versión "${v.nombre}"`;
      }

      const foto = construirFotoDesdeRefs(padron, refs);
      const corte = m.corte.trim();
      const nombre = (m.nombre || '').trim() || `Corte ${corte}`;
      const version = {
        nombre, creado: new Date().toISOString(), fechaCorte: corte, origen: 'archivo',
        archivoPadron: m.archivoPadron.name, fuenteArmado, manzanasFaltantes: foto.faltantes.length,
        extras: foto.extras, resumenDistrito: foto.resumenDistrito, padronDistrito: foto.padronDistrito,
      };
      const id = await persistirVersion(version);
      setModalCorteAnterior({ isOpen: false });
      setVistaVersiones('historial');
      setFichaVersionId(id);
      setSuccessMessage(`Corte "${nombre}" agregado con ${version.extras.length} extraordinarias.${foto.faltantes.length > 0 ? ` ⚠ ${foto.faltantes.length} manzana(s) del armado no existían en ese padrón y se contaron en 0.` : ''}`);
    } catch (err) {
      console.error(err);
      fallar('No se pudo guardar en la nube. Revisa tu conexión e intenta de nuevo.');
    }
  };

  const eliminarVersionExtra = (version) => {
    setModalConfig({
      isOpen: true, peligro: true, confirmLabel: 'Sí, borrar',
      message: `Vas a borrar la versión "${version.nombre}". Ya no se podrá comparar contra ella y no se puede deshacer.`,
      onConfirm: async () => {
        try {
          if (isCloudEnabled && db && user) {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`, 'versionesExtra', version.id));
          } else {
            const lista = versionesExtra.filter(v => v.id !== version.id);
            localStorage.setItem(claveLocalVersionesExtra, JSON.stringify(lista));
            setVersionesExtra(lista);
          }
        } catch (err) { setErrorMessage('No se pudo eliminar la versión.'); }
      },
    });
  };

  const fotoPorId = (id) => id === 'actual' ? fotoExtraActual : versionesExtra.find(v => v.id === id) || null;
  const comparacionVersiones = useMemo(() => {
    const A = fotoPorId(compVersionA), B = fotoPorId(compVersionB);
    if (!A || !B || A === B) return null;
    return { A, B, ...compararVersionesExtra(A, B) };
  }, [compVersionA, compVersionB, versionesExtra, fotoExtraActual]);

  // Etiquetas y colores de cada tipo de cambio (pantalla: semáforo; Excel: paleta del Manual INE).
  const ESTADOS_CAMBIO = {
    nueva: { label: 'Nueva', cls: 'bg-emerald-100 text-emerald-700 border-emerald-300', xls: 'C5A989' },
    eliminada: { label: 'Eliminada', cls: 'bg-red-100 text-red-700 border-red-300', xls: 'B2B2B2' },
    armado: { label: 'Cambió armado', cls: 'bg-amber-100 text-amber-800 border-amber-300', xls: 'DDD4CE' },
    casillas: { label: 'Cambian casillas', cls: 'bg-pink-100 text-pink-800 border-pink-300', xls: 'C5C9CC' },
    padron: { label: 'Solo padrón', cls: 'bg-slate-100 text-slate-600 border-slate-200', xls: null },
    igual: { label: 'Sin cambio', cls: 'bg-white text-slate-400 border-slate-200', xls: null },
  };
  const ESTADOS_RELEVANTES = ['nueva', 'eliminada', 'armado', 'casillas'];

  const etiquetaVersion = (v) => v.id === 'actual' ? `Armado actual${v.fechaCorte ? ` (corte ${v.fechaCorte})` : ''}` : `${v.nombre}${v.fechaCorte ? ` (corte ${v.fechaCorte})` : ''}`;
  const origenVersion = (v) => {
    if (v.id === 'actual') return 'Armado actual con el padrón cargado ahora.';
    if (v.origen === 'archivo') return `Calculada con el padrón "${v.archivoPadron}" y ${v.fuenteArmado}.${v.manzanasFaltantes ? ` ${v.manzanasFaltantes} manzana(s) no existían en ese padrón (se contaron en 0).` : ''}`;
    const basica = (v.extras || []).length > 0 && !(v.extras || []).some(e => e.localidades);
    return `Guardada del armado el ${new Date(v.creado).toLocaleString('es-MX')}${basica ? ' (guardada antes de la ficha completa: sin localidades, reparto ni padrón del distrito).' : '.'}`;
  };
  const textoLocalidades = (e) => e?.localidades ? e.localidades.map(l => `${l.c}${l.n ? ` ${l.n}` : ''}`).join(', ') : '—';
  const textoCasillas = (e) => e ? (e.nomenclaturaPadron || `${e.casillasPadron} casilla(s)`) : '—';
  // Texto corto de cada cambio, compartido por la pantalla, el Excel y el PDF.
  const describirCambioExtra = (d) => {
    const a = d.antes, b = d.despues;
    if (d.estado === 'nueva') return `Sede ${b.sede} · ${b.manzanas.length} mzas · Locs: ${textoLocalidades(b)}`;
    if (d.estado === 'eliminada') return `Tenía sede ${a.sede} · ${a.manzanas.length} mzas · Locs: ${textoLocalidades(a)}`;
    const partes = [];
    if (a.sede !== b.sede) partes.push(`Sede: ${a.sede} → ${b.sede}`);
    if (d.manzanasAgregadas.length) partes.push(`+ Mzas: ${d.manzanasAgregadas.join(', ')}`);
    if (d.manzanasQuitadas.length) partes.push(`- Mzas: ${d.manzanasQuitadas.join(', ')}`);
    if (d.localidadesAgregadas.length) partes.push(`+ Loc: ${d.localidadesAgregadas.map(l => `${l.c} ${l.n}`.trim()).join(', ')}`);
    if (d.localidadesQuitadas.length) partes.push(`- Loc: ${d.localidadesQuitadas.map(l => `${l.c} ${l.n}`.trim()).join(', ')}`);
    if (d.estado === 'casillas') partes.push(`Mismas manzanas; con el padrón del corte pasa de ${textoCasillas(a)} a ${textoCasillas(b)}`);
    if (d.estado === 'padron') partes.push('Mismas manzanas y casillas; solo cambió el padrón/lista del corte');
    return partes.join(' · ');
  };

  // Indicadores de cada foto — los mismos en "Comparar", "Historial", Excel y PDF. Las versiones
  // guardadas antes de que existiera un dato lo muestran como "—" en vez de 0, para no inventar
  // diferencias.
  const sumaExtras = (f, k) => (f.extras || []).reduce((t, e) => t + (e[k] || 0), 0);
  const INDICADORES_VERSION = [
    ['Padrón del corte', 'Padrón electoral del distrito', f => f.padronDistrito?.padron],
    ['Padrón del corte', 'Lista nominal del distrito', f => f.padronDistrito?.lista],
    ['Padrón del corte', 'Secciones', f => f.padronDistrito?.secciones],
    ['Padrón del corte', 'Manzanas', f => f.padronDistrito?.manzanas],
    ['Casillas del distrito', 'Total por padrón', f => f.resumenDistrito?.totalPadron],
    ['Casillas del distrito', 'Total por lista nominal', f => f.resumenDistrito?.totalLista],
    ['Casillas del distrito', 'Básicas', f => f.resumenDistrito?.basicasPadron],
    ['Casillas del distrito', 'Contiguas', f => f.resumenDistrito?.contiguasPadron],
    ['Casillas del distrito', 'Secciones que no instalan', f => f.resumenDistrito?.seccionesNoInstala],
    ['Extraordinarias', 'Extraordinarias (sedes)', f => (f.extras || []).filter(e => (e.casillasPadron || 0) > 0).length],
    ['Extraordinarias', 'Casillas por padrón', f => sumaExtras(f, 'casillasPadron')],
    ['Extraordinarias', 'Casillas por lista nominal', f => sumaExtras(f, 'casillasLista')],
    ['Extraordinarias', 'Localidades atendidas', f => (f.extras || []).every(e => Array.isArray(e.localidades)) ? new Set((f.extras || []).flatMap(e => e.localidades.map(l => `${e.municipio}|${l.c}`))).size : undefined],
    ['Extraordinarias', 'Manzanas atendidas', f => new Set((f.extras || []).flatMap(e => e.manzanas || [])).size],
    ['Extraordinarias', 'Padrón atendido', f => sumaExtras(f, 'padron')],
    ['Extraordinarias', '% del padrón del distrito', f => f.padronDistrito?.padron ? Math.round(sumaExtras(f, 'padron') / f.padronDistrito.padron * 1000) / 10 : undefined],
  ];
  const filasIndicadores = (fotos) => INDICADORES_VERSION.map(([grupo, concepto, fn]) => ({
    grupo, concepto, esPorcentaje: concepto.startsWith('%'),
    valores: fotos.map(f => { const v = fn(f); return typeof v === 'number' && !isNaN(v) ? v : null; }),
  }));
  const fmtNum = (n, pct) => n === null || n === undefined ? '—' : `${n.toLocaleString('es-MX')}${pct ? '%' : ''}`;
  const fmtDiferencia = (n, pct) => n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${(pct ? Math.round(n * 10) / 10 : n).toLocaleString('es-MX')}${pct ? ' pts' : ''}`;

  // Historial completo: todas las versiones en orden de corte + el armado actual al final, con la
  // evolución de cada extraordinaria columna por columna (cada celda comparada con la anterior).
  const historialVersiones = useMemo(() => {
    if (versionesExtra.length === 0) return null;
    const fotos = [...versionesExtra, fotoExtraActual];
    const mapas = fotos.map(f => new Map((f.extras || []).map(e => [e.clave, e])));
    const referencias = new Map();
    fotos.forEach(f => (f.extras || []).forEach(e => { if (!referencias.has(e.clave)) referencias.set(e.clave, e); }));
    const filas = [...referencias.values()].map(ref => {
      const celdas = mapas.map((m, i) => {
        const e = m.get(ref.clave) || null;
        const estado = i === 0 ? (e ? 'igual' : 'vacia') : clasificarCambioExtra(mapas[i - 1].get(ref.clave) || null, e);
        return { e, estado };
      });
      return { clave: ref.clave, seccion: ref.seccion, tipo: ref.tipo, celdas, relevante: celdas.some(c => ESTADOS_RELEVANTES.includes(c.estado)) };
    }).sort((x, y) => x.seccion.localeCompare(y.seccion, undefined, { numeric: true }) || x.tipo.localeCompare(y.tipo, undefined, { numeric: true }));
    return { fotos, filas };
  }, [versionesExtra, fotoExtraActual]);

  const exportarAnalisisVersionesExcel = () => {
    if (!window.XLSX || !historialVersiones) return;
    const XL = window.XLSX;
    // Paleta del Manual INE: encabezados Gris Oxford con blanco, grupos en Beige con negro.
    const estiloHeader = { fill: { patternType: 'solid', fgColor: { rgb: '454248' } }, font: { color: { rgb: 'FFFFFF' }, bold: true, sz: 10 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estiloGrupo = { fill: { patternType: 'solid', fgColor: { rgb: 'C5A989' } }, font: { bold: true, color: { rgb: '000000' } } };
    const estiloTitulo = { font: { bold: true, sz: 13, color: { rgb: '000000' } } };
    const estiloTotal = { fill: { patternType: 'solid', fgColor: { rgb: 'DDD4CE' } }, font: { bold: true, color: { rgb: '000000' } } };
    const estiloEstado = (estado) => ESTADOS_CAMBIO[estado]?.xls ? { fill: { patternType: 'solid', fgColor: { rgb: ESTADOS_CAMBIO[estado].xls } }, font: { bold: true, color: { rgb: '000000' } }, alignment: { wrapText: true, vertical: 'top' } } : { alignment: { wrapText: true, vertical: 'top' } };
    const wb = XL.utils.book_new();
    const usados = new Set();
    const nombreHoja = (base) => {
      const limpio = base.replace(/[\[\]:*?\/\\]/g, '').trim();
      let n = limpio.slice(0, 31), i = 2;
      while (usados.has(n)) { const suf = ` (${i++})`; n = limpio.slice(0, 31 - suf.length) + suf; }
      usados.add(n); return n;
    };
    const subtitulo = `Distrito ${f4(distritoInfo.numero)}${cabeceraDistrital ? ` ${cabeceraDistrital}` : ''} · Generado: ${new Date().toLocaleString('es-MX')}`;
    const pintarFila = (ws, r, ncols, estilo) => { for (let c = 0; c < ncols; c++) { const a = XL.utils.encode_cell({ r, c }); ws[a] = ws[a] || { t: 's', v: '' }; ws[a].s = estilo; } };

    const hojaIndicadores = (titulo, fotos, conDif, filasExtra = []) => {
      const header = ['Concepto', ...fotos.map(etiquetaVersion), ...(conDif ? ['Diferencia'] : [])];
      const rows = [[titulo], [subtitulo], [], header];
      const filasGrupo = [];
      let g = null;
      filasIndicadores(fotos).forEach(f => {
        if (f.grupo !== g) { g = f.grupo; filasGrupo.push(rows.length); rows.push([g]); }
        const fila = [f.concepto, ...f.valores.map(v => v === null ? '—' : v)];
        if (conDif) { const [a, b] = f.valores; fila.push(a === null || b === null ? '—' : fmtDiferencia(b - a, f.esPorcentaje)); }
        rows.push(fila);
      });
      const inicioExtra = rows.length;
      rows.push(...filasExtra);
      const ws = XL.utils.aoa_to_sheet(rows);
      ws['!cols'] = [{ wch: 42 }, ...fotos.map(() => ({ wch: 26 })), ...(conDif ? [{ wch: 14 }] : [])];
      ws['A1'].s = estiloTitulo;
      pintarFila(ws, 3, header.length, estiloHeader);
      filasGrupo.forEach(r => pintarFila(ws, r, header.length, estiloGrupo));
      return { ws, inicioExtra };
    };

    // 1. Historial por corte
    XL.utils.book_append_sheet(wb, hojaIndicadores('Historial de versiones — Proyección con Casillas Extraordinarias', historialVersiones.fotos, false).ws, nombreHoja('Historial por corte'));

    // 2. Evolución por casilla
    {
      const header = ['Sección', 'Casilla', ...historialVersiones.fotos.map(etiquetaVersion)];
      const rows = [header, ...historialVersiones.filas.map(fila => [fila.seccion, fila.tipo, ...fila.celdas.map((c, i) => {
        if (!c.e) return c.estado === 'eliminada' ? 'Eliminada' : '';
        const txt = `${textoCasillas(c.e)} · Padrón ${c.e.padron} · Lista ${c.e.lista} · ${c.e.manzanas.length} mzas`;
        return i > 0 && c.estado !== 'igual' ? `[${ESTADOS_CAMBIO[c.estado].label}] ${txt}` : txt;
      })])];
      const leyenda = rows.length + 1;
      rows.push([], ['Leyenda'], ...Object.values(ESTADOS_CAMBIO).filter(x => x.xls).map(x => [x.label]));
      const ws = XL.utils.aoa_to_sheet(rows);
      ws['!cols'] = [{ wch: 9 }, { wch: 9 }, ...historialVersiones.fotos.map(() => ({ wch: 38 }))];
      pintarFila(ws, 0, header.length, estiloHeader);
      historialVersiones.filas.forEach((fila, i) => fila.celdas.forEach((c, j) => {
        const a = XL.utils.encode_cell({ r: i + 1, c: j + 2 });
        if (ws[a]) ws[a].s = estiloEstado(j === 0 ? 'igual' : c.estado);
      }));
      Object.values(ESTADOS_CAMBIO).filter(x => x.xls).forEach((x, i) => { const a = XL.utils.encode_cell({ r: leyenda + 1 + i, c: 0 }); if (ws[a]) ws[a].s = { fill: { patternType: 'solid', fgColor: { rgb: x.xls } }, font: { bold: true, color: { rgb: '000000' } } }; });
      ws['!autofilter'] = { ref: XL.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: historialVersiones.filas.length, c: header.length - 1 } }) };
      XL.utils.book_append_sheet(wb, ws, nombreHoja('Evolución por casilla'));
    }

    // 3. Comparativo de las dos versiones seleccionadas
    if (comparacionVersiones) {
      const cv = comparacionVersiones;
      const conteoFilas = [[], ['Movimiento', 'Extraordinarias'], ...Object.entries(ESTADOS_CAMBIO).map(([k, x]) => [x.label, cv.conteo[k] || 0])];
      const { ws, inicioExtra } = hojaIndicadores(`Comparativo: ${etiquetaVersion(cv.A)} vs ${etiquetaVersion(cv.B)}`, [cv.A, cv.B], true, conteoFilas);
      pintarFila(ws, inicioExtra + 1, 2, estiloHeader);
      XL.utils.book_append_sheet(wb, ws, nombreHoja('Comparativo'));

      const header = ['Movimiento', 'Sección', 'Casilla', 'Casillas (P) antes', 'Casillas (P) después', 'Casillas (L) antes', 'Casillas (L) después', 'Localidades antes', 'Localidades después', 'Mzas antes', 'Mzas después', 'Manzanas agregadas', 'Manzanas quitadas', 'Padrón antes', 'Padrón después', 'Dif. padrón', 'Lista antes', 'Lista después', 'Dif. lista', 'Detalle'];
      const rows = [header, ...cv.detalle.map(d => {
        const a = d.antes, b = d.despues;
        return [ESTADOS_CAMBIO[d.estado].label, d.seccion, d.tipo,
          a ? textoCasillas(a) : '', b ? textoCasillas(b) : '', a ? (a.nomenclaturaLista || a.casillasLista) : '', b ? (b.nomenclaturaLista || b.casillasLista) : '',
          a ? textoLocalidades(a) : '', b ? textoLocalidades(b) : '', a ? a.manzanas.length : '', b ? b.manzanas.length : '',
          d.manzanasAgregadas.join(', '), d.manzanasQuitadas.join(', '),
          a ? a.padron : '', b ? b.padron : '', (b ? b.padron : 0) - (a ? a.padron : 0),
          a ? a.lista : '', b ? b.lista : '', (b ? b.lista : 0) - (a ? a.lista : 0),
          d.estado === 'igual' ? '' : describirCambioExtra(d)];
      })];
      const ws2 = XL.utils.aoa_to_sheet(rows);
      ws2['!cols'] = header.map((h, i) => ({ wch: [7, 8, 11, 12, 19].includes(i) ? 40 : Math.max(10, h.length + 2) }));
      pintarFila(ws2, 0, header.length, estiloHeader);
      cv.detalle.forEach((d, i) => { const a = XL.utils.encode_cell({ r: i + 1, c: 0 }); if (ws2[a]) ws2[a].s = estiloEstado(d.estado); });
      ws2['!autofilter'] = { ref: XL.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: cv.detalle.length, c: header.length - 1 } }) };
      XL.utils.book_append_sheet(wb, ws2, nombreHoja('Detalle comparativo'));
    }

    // 4. Ficha completa de cada versión (y del armado actual)
    historialVersiones.fotos.forEach(f => {
      const header = ['Sección', 'Municipio', 'Casilla', 'Casillas (Padrón)', 'Nomenclatura (Padrón)', 'Reparto del padrón', 'Casillas (Lista)', 'Nomenclatura (Lista)', 'Reparto de la lista', 'Nº localidades', 'Localidades', 'Nº manzanas', 'Manzanas (padrón / lista)', 'Padrón', 'Lista Nominal'];
      const extras = f.extras || [];
      const rows = [[`Ficha: ${etiquetaVersion(f)}`], [origenVersion(f)], [subtitulo], header,
        ...extras.map(e => [e.seccion, e.municipio || '', e.tipo, e.casillasPadron, e.nomenclaturaPadron || '', (e.repartoPadron || []).map(r => `${r.n}: ${r.v}`).join(' · '), e.casillasLista, e.nomenclaturaLista || '', (e.repartoLista || []).map(r => `${r.n}: ${r.v}`).join(' · '),
          e.localidades ? e.localidades.length : '', textoLocalidades(e), (e.manzanas || []).length,
          e.manzanasDetalle ? e.manzanasDetalle.map(m => `${m.k} (${m.p}/${m.l})`).join(', ') : (e.manzanas || []).join(', '), e.padron, e.lista]),
        ['TOTAL', '', `${extras.length} extraordinarias`, sumaExtras(f, 'casillasPadron'), '', '', sumaExtras(f, 'casillasLista'), '', '', '', '', new Set(extras.flatMap(e => e.manzanas || [])).size, '', sumaExtras(f, 'padron'), sumaExtras(f, 'lista')],
      ];
      const ws = XL.utils.aoa_to_sheet(rows);
      ws['!cols'] = header.map((h, i) => ({ wch: [5, 8, 10, 12].includes(i) ? 40 : Math.max(10, h.length + 2) }));
      ws['A1'].s = estiloTitulo;
      pintarFila(ws, 3, header.length, estiloHeader);
      pintarFila(ws, rows.length - 1, header.length, estiloTotal);
      XL.utils.book_append_sheet(wb, ws, nombreHoja(`Ficha ${f.id === 'actual' ? 'Actual' : f.nombre}`));
    });

    XL.writeFile(aplicarFuenteInstitucional(wb), `Analisis_Versiones_Extra_D${f4(distritoInfo.numero)}_${obtenerFechaHoraArchivo()}.xlsx`);
  };

  // Casillas por tipo (padrón y lista) para las gráficas del Resumen y del PDF. Sale de la misma
  // foto que se guarda en cada versión, así pantalla, PDF y versiones cuadran siempre.
  const filasTiposCasilla = useMemo(() => {
    const rd = fotoExtraActual.resumenDistrito;
    return [
      { label: 'Básicas', valores: [rd.basicasPadron, rd.basicasLista] },
      { label: 'Contiguas', valores: [rd.contiguasPadron, rd.contiguasLista] },
      { label: 'Extraordinarias', valores: [rd.extraordinarias, rd.extraordinarias] },
      { label: 'Extraordinarias contiguas', valores: [rd.extraContiguasPadron, rd.extraContiguasLista] },
      { label: 'Especiales', valores: [rd.especiales, rd.especiales] },
    ];
  }, [fotoExtraActual]);

  // Tabla de indicadores agrupados. modo 'dos': A, B y columna de diferencia; modo 'historial':
  // una columna por corte con la variación contra la columna anterior.
  const renderTablaIndicadores = (fotos, modo) => {
    const filas = filasIndicadores(fotos);
    const columnas = fotos.length + (modo === 'dos' ? 2 : 1);
    let grupoPrevio = null;
    return (
      <div className="overflow-x-auto rounded-2xl border-2 border-slate-200 mb-4">
        <table className="w-full text-xs">
          <thead className="bg-oxford-500 text-white">
            <tr>
              <th className="text-left px-3 py-2 font-black uppercase text-[10px]">Concepto</th>
              {fotos.map(f => (
                <th key={f.id} className="text-right px-3 py-2 align-bottom">
                  <div className="font-black uppercase text-[10px] whitespace-nowrap">{f.id === 'actual' ? 'Actual' : f.nombre}</div>
                  <div className="text-[9px] font-bold text-oxford-100 whitespace-nowrap">{f.fechaCorte ? `corte ${f.fechaCorte}` : 'sin corte'}</div>
                </th>
              ))}
              {modo === 'dos' && <th className="text-right px-3 py-2 font-black uppercase text-[10px]">Dif.</th>}
            </tr>
          </thead>
          <tbody>
            {filas.map(fila => {
              const encabezado = fila.grupo !== grupoPrevio;
              grupoPrevio = fila.grupo;
              const [a, b] = fila.valores;
              const d = modo === 'dos' && a !== null && b !== null ? b - a : null;
              return (
                <React.Fragment key={`${fila.grupo}-${fila.concepto}`}>
                  {encabezado && <tr className="bg-beige-100"><td colSpan={columnas} className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-oxford-700">{fila.grupo}</td></tr>}
                  <tr className="border-t border-slate-100">
                    <td className="px-3 py-1.5 font-bold text-slate-700">{fila.concepto}</td>
                    {fila.valores.map((v, i) => {
                      const prev = i > 0 ? fila.valores[i - 1] : null;
                      const dv = modo === 'historial' && i > 0 && v !== null && prev !== null ? v - prev : null;
                      return (
                        <td key={i} className="px-3 py-1.5 text-right whitespace-nowrap">
                          <span className="font-bold text-slate-800">{fmtNum(v, fila.esPorcentaje)}</span>
                          {dv ? <span className={`ml-1.5 text-[9px] font-black ${dv > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{fmtDiferencia(dv, fila.esPorcentaje)}</span> : null}
                        </td>
                      );
                    })}
                    {modo === 'dos' && <td className={`px-3 py-1.5 text-right font-black whitespace-nowrap ${d === null || d === 0 ? 'text-slate-400' : d > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{fmtDiferencia(d, fila.esPorcentaje)}</td>}
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const todasLasCasillasEquipamiento = useMemo(() => {
     const lista = [];
     filasConsolidadoFinal.forEach(row => {
         const count = equipConfig.modoProyeccion === 'padron' ? row.countPadron : row.countLista;
         for (let i = 0; i < count; i++) {
             let nom = '';
             if (row.categoria === 'ESPECIAL') { nom = row.nomenclaturaPadron; }
             else if (row.categoria === 'EXTRAORDINARIA') { nom = i === 0 ? row.nomenclaturaPadron.split(',')[0] : `${row.nomenclaturaPadron.split(',')[0]}C${i}`; }
             else { nom = i === 0 ? 'B' : `C${i}`; }
             lista.push({ id: `${row.seccion}-${nom}`, seccion: row.seccion, municipio: row.mun, nombre: nom, categoria: row.categoria });
         }
     });
     return lista;
  }, [filasConsolidadoFinal, equipConfig.modoProyeccion]);

  const casillasAsignacionFiltradas = useMemo(() => {
      // Admite varias secciones/casillas a la vez separadas por coma, espacio o punto y coma
      // (ej. "33, 35 40") para poder seleccionarlas juntas de un solo golpe.
      const terminos = busquedaAsignacion.split(/[,;\s]+/).map(t => t.trim().toLowerCase()).filter(Boolean);
      if (terminos.length === 0) return todasLasCasillasEquipamiento;
      return todasLasCasillasEquipamiento.filter(c => terminos.some(q => f4(c.seccion).includes(q) || String(c.seccion).includes(q) || String(c.nombre).toLowerCase().includes(q)));
  }, [todasLasCasillasEquipamiento, busquedaAsignacion]);

  // Agrupa por sección para poder seleccionar la sección completa de un solo clic
  // (todas sus casillas) en vez de una por una.
  const seccionesParaAsignacion = useMemo(() => {
      const grupos = {};
      todasLasCasillasEquipamiento.forEach(c => {
          const sec = f4(c.seccion);
          if (!grupos[sec]) grupos[sec] = { seccion: c.seccion, ids: [] };
          grupos[sec].ids.push(c.id);
      });
      return Object.values(grupos).sort((a, b) => (parseInt(a.seccion) || 0) - (parseInt(b.seccion) || 0));
  }, [todasLasCasillasEquipamiento]);

  const seccionesUbicacion = useMemo(() => {
      const grupos = {};
      todasLasCasillasEquipamiento.forEach(c => {
          const secId = normalizarClave(c.seccion);
          if (!grupos[secId]) grupos[secId] = { seccion: c.seccion, municipio: c.municipio, casillas: [] };
          const clave = claveCasillaUbicacion(c.seccion, c.nombre);
          const asign = ubicacionCasillas[clave];
          const dom = asign ? domicilios[asign.domicilioId] : null;
          // Grupo físico: básica + sus contiguas comparten domicilio ('B'); cada extraordinaria
          // (con sus propias contiguas) y cada especial forman su propio grupo. Nunca se cruzan
          // entre sí, porque en la realidad casi siempre tienen domicilios distintos.
          const grupoFisico = c.categoria === 'BASICA' ? 'B' : String(c.nombre).replace(/C\d+$/, '');
          grupos[secId].casillas.push({ clave, nombre: c.nombre, categoria: c.categoria, grupoFisico, asign, dom });
      });
      return Object.values(grupos).map(g => {
          const domiciliosUnicos = new Set(g.casillas.filter(c => c.asign).map(c => c.asign.domicilioId));
          const asignadas = g.casillas.filter(c => c.asign).length;
          let estado;
          if (asignadas === 0) estado = 'sin_asignar';
          else if (asignadas < g.casillas.length) estado = 'parcial';
          else if (domiciliosUnicos.size === 1) estado = 'completo_unico';
          else estado = 'completo_multiple';

          // Clusters completables automáticamente: mismo grupo físico, con UN solo domicilio
          // consistente entre las casillas ya asignadas y al menos una casilla faltante.
          const clustersPorGrupo = {};
          g.casillas.forEach(c => { (clustersPorGrupo[c.grupoFisico] = clustersPorGrupo[c.grupoFisico] || []).push(c); });
          const clustersCompletables = Object.values(clustersPorGrupo).map(casillasCluster => {
              const asignadasCluster = casillasCluster.filter(c => c.asign);
              const faltantes = casillasCluster.filter(c => !c.asign);
              const domiciliosIdsCluster = new Set(asignadasCluster.map(c => c.asign.domicilioId));
              if (asignadasCluster.length === 0 || faltantes.length === 0 || domiciliosIdsCluster.size !== 1) return null;
              return { claveOrigen: asignadasCluster[0].clave, faltantes: faltantes.map(c => c.clave) };
          }).filter(Boolean);
          const totalFaltantesCompletables = clustersCompletables.reduce((s, c) => s + c.faltantes.length, 0);

          return { ...g, asignadas, total: g.casillas.length, domiciliosUnicos: domiciliosUnicos.size, estado, clustersCompletables, totalFaltantesCompletables };
      }).sort((a, b) => (parseInt(a.seccion) || 0) - (parseInt(b.seccion) || 0));
  }, [todasLasCasillasEquipamiento, ubicacionCasillas, domicilios]);

  const completarClustersAutomaticamente = (clustersCompletables) => {
      clustersCompletables.forEach(cluster => copiarDomicilioDeCasilla(cluster.claveOrigen, cluster.faltantes));
  };

  const borrarDomicilioDeCasilla = (clave) => {
      setUbicacionCasillas(prev => {
          const next = { ...prev };
          delete next[clave];
          return next;
      });
  };

  // "Reiniciar": borra el ARMADO del distrito para todo el equipo — extraordinarias, especiales y
  // sede de las básicas — y lo deja listo para armar desde cero. No toca domicilios/ubicación
  // (tienen su propia "Limpieza Total"), equipamiento, folios, fecha de corte, reportes del SUC,
  // la cabecera ni las versiones guardadas. Casillas y sede de básicas se toman siempre tal cual
  // de la nube, así que los compañeros con el distrito abierto reciben el reinicio solos.
  const reiniciarArmadoDistrito = () => {
    setModalConfig({
      isOpen: true, peligro: true, confirmLabel: 'Sí, reiniciar',
      message: `Estás a punto de reiniciar todos los cambios del armado del Distrito ${f4(distritoInfo.numero)}: se borrarán todas las extraordinarias, las especiales, la sede de las básicas y las secciones de menos de 100 asignadas a otra. Domicilios, equipamiento, folios y versiones guardadas no se tocan. Afecta a todo tu equipo y no se puede deshacer. ¿Continuar?`,
      onConfirm: () => {
        if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
        isLocalActionActive.current = true;
        setCasillasGlobales([]);
        setBasicaSedePorSeccion({});
        setSeccionesAsignadas({});
        setImportJsonAvisos(null);
        try {
          localStorage.removeItem(`proyector_casillas_D${distritoInfo.numero}`);
          localStorage.removeItem(`proyector_basicaSedePorSeccion_D${distritoInfo.numero}`);
          localStorage.removeItem(`proyector_seccionesAsignadas_D${distritoInfo.numero}`);
        } catch (e) {}
        setReinicioDesbloqueado(false);
        setSuccessMessage(`Armado del Distrito ${f4(distritoInfo.numero)} reiniciado: ya no hay extraordinarias, especiales ni sede de básicas.`);
      },
    });
  };

  // El botón de reinicio se vuelve a bloquear solo a los 15 segundos de desbloquearlo.
  useEffect(() => {
    if (!reinicioDesbloqueado) return;
    const t = setTimeout(() => setReinicioDesbloqueado(false), 15000);
    return () => clearTimeout(t);
  }, [reinicioDesbloqueado]);

  const limpiarTodosLosDomicilios = () => {
      setModalConfig({
          isOpen: true, peligro: true, confirmLabel: 'Sí, borrar todo',
          message: 'Esto borrará TODOS los domicilios y ubicaciones asignadas del distrito (todas las secciones), y también el historial de "Última Actualización". No se puede deshacer. ¿Continuar?',
          onConfirm: () => {
              isLocalActionActive.current = true;
              setDomicilios({});
              setUbicacionCasillas({});
              setHistorialCambiosDomicilio([]);
              setLimpiezaDomiciliosBloqueada(true);
          }
      });
  };

  // Congela qué secciones se muestran según los filtros/búsqueda actuales, para que al
  // editar un domicilio la fila no desaparezca de golpe si su nuevo estado ya no encaja
  // en el filtro activo. Solo se vuelve a calcular cuando el usuario toca un filtro,
  // la búsqueda, o cambia el conjunto de secciones (nuevo distrito/padrón).
  const firmaSeccionesUbicacion = useMemo(() => seccionesUbicacion.map(g => String(g.seccion)).join('|'), [seccionesUbicacion]);

  useEffect(() => {
      const filtrado = seccionesUbicacion
          .filter(g => !busquedaUbicacion.trim() || f4(g.seccion).includes(busquedaUbicacion.trim()))
          .filter(g => filtroEstadoUbicacion === 'todas' || (filtroEstadoUbicacion === 'completo' ? g.estado.startsWith('completo') : g.estado === filtroEstadoUbicacion))
          .filter(g => filtroTipoUbicacion === 'todos' || g.casillas.some(c => (c.dom?.tipoDomicilio || (c.dom ? 'SIN TIPO' : null)) === filtroTipoUbicacion));
      setSeccionesVisiblesUbicacion(filtrado.map(g => g.seccion));
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busquedaUbicacion, filtroEstadoUbicacion, filtroTipoUbicacion, firmaSeccionesUbicacion]);

  const gruposUbicacionMostrados = useMemo(() => {
      const idsVisibles = new Set(seccionesVisiblesUbicacion);
      return seccionesUbicacion.filter(g => idsVisibles.has(g.seccion));
  }, [seccionesUbicacion, seccionesVisiblesUbicacion]);

  const conteoTiposDomicilio = useMemo(() => {
      const counts = {};
      Object.values(domicilios).forEach(d => {
          const t = (d.tipoDomicilio || '').trim() || 'SIN TIPO';
          counts[t] = (counts[t] || 0) + 1;
      });
      return counts;
  }, [domicilios]);

  // Número de secciones distintas que tienen al menos una casilla con domicilio de cada tipo
  // (una misma sección puede sumar a más de un tipo si tiene domicilios mixtos).
  const seccionesPorTipoDomicilio = useMemo(() => {
      const counts = {};
      seccionesUbicacion.forEach(g => {
          const tiposEnSeccion = new Set(
              g.casillas.filter(c => c.dom?.tipoDomicilio).map(c => (c.dom.tipoDomicilio || '').trim() || 'SIN TIPO')
          );
          tiposEnSeccion.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
      });
      return counts;
  }, [seccionesUbicacion]);

  const statsEquipamiento = useMemo(() => {
     let b_c = 0, extra = 0, esp = 0;
     todasLasCasillasEquipamiento.forEach(c => {
         if (c.categoria === 'ESPECIAL') esp++;
         else if (c.categoria === 'EXTRAORDINARIA') extra++;
         else b_c++;
     });
     return { b_c, extra, esp, total: b_c + extra + esp };
  }, [todasLasCasillasEquipamiento]);

  // La mampara de accesibilidad es un extra OBLIGATORIO (1 por cada 4 casillas que comparten
  // domicilio), nunca condicional a si el domicilio ya es accesible. Cuando el Módulo de
  // Ubicación ya tiene el domicilio real de una casilla, se agrupa por ese domicilio real (así
  // se refleja si en la práctica el domicilio se dividió o se unificó distinto a lo asumido).
  // Las casillas que AÚN no se han capturado en Ubicación jamás se excluyen: siguen agrupándose
  // con la regla estructural de siempre (básica + contiguas, o cada extraordinaria + sus
  // contiguas, o cada especial por separado) para que el requerimiento nunca se subestime.
  const mamparasAccesibilidadPorDomicilio = useMemo(() => {
     const gruposReales = {};
     const gruposDefault = {};
     todasLasCasillasEquipamiento.forEach(c => {
         const clave = claveCasillaUbicacion(c.seccion, c.nombre);
         const asign = ubicacionCasillas[clave];
         if (asign && asign.domicilioId) {
             const dom = domicilios[asign.domicilioId];
             const key = `real-${asign.domicilioId}`;
             if (!gruposReales[key]) gruposReales[key] = { municipio: c.municipio, seccion: c.seccion, domicilio: dom?.domicilio || '(domicilio sin dirección)', tipoDomicilio: dom?.tipoDomicilio || '', categorias: new Set(), casillas: [] };
             gruposReales[key].categorias.add(c.categoria);
             gruposReales[key].casillas.push(c.nombre);
         } else {
             const domicilioBase = c.categoria === 'BASICA' ? 'B' : String(c.nombre).replace(/C\d+$/, '');
             const key = `${c.seccion}-${domicilioBase}`;
             if (!gruposDefault[key]) gruposDefault[key] = { municipio: c.municipio, seccion: c.seccion, domicilio: domicilioBase, tipoDomicilio: '', categorias: new Set([c.categoria]), casillas: [] };
             gruposDefault[key].casillas.push(c.nombre);
         }
     });
     let totalMamparasAccesibilidad = 0;
     const detalle = [...Object.values(gruposReales), ...Object.values(gruposDefault)]
        .sort((a, b) => (parseInt(a.seccion) || 0) - (parseInt(b.seccion) || 0) || String(a.domicilio).localeCompare(String(b.domicilio), undefined, { numeric: true }))
        .map(g => {
            const mamparas = Math.ceil(g.casillas.length / 4);
            totalMamparasAccesibilidad += mamparas;
            const categoria = g.categorias.size > 1 ? 'MIXTO' : [...g.categorias][0];
            return { municipio: g.municipio, seccion: g.seccion, domicilio: g.domicilio, tipoDomicilio: g.tipoDomicilio, categoria, numCasillas: g.casillas.length, casillas: g.casillas, mamparas };
        });
     return { total: totalMamparasAccesibilidad, totalDomicilios: detalle.length, detalle };
  }, [todasLasCasillasEquipamiento, ubicacionCasillas, domicilios]);

  const equipamientoDistrital = useMemo(() => {
      const totales = {
          mobiliario: { tablonesMesas: 0 },
          sillas: { total: 0, fmdcu: 0, nacionales: 0, locales: 0, urna: 0, mamparas: 0 },
          materialIne: { canceles: 0, mamparas: 0, marcadorasCredenciales: 0, liquidosIndelebles: 0, marcadoresBoletas: 0, urnasFederales: 0 },
          materialOpl: { urnasLocales: 0, basesPortaUrna: 0, cancelPorCasilla: 0 }
      };
      todasLasCasillasEquipamiento.forEach(c => {
          const tipo = mamparasPorCasilla[c.id] || 'mampara';
          const req = calcularEquipamientoCasilla(equipConfig.totalElecciones, tipo === 'mampara', equipConfig);
          totales.mobiliario.tablonesMesas += req.mobiliario.tablonesMesas;
          totales.sillas.total += req.sillas.total; totales.sillas.fmdcu += req.sillas.fmdcu; totales.sillas.nacionales += req.sillas.nacionales; totales.sillas.locales += req.sillas.locales; totales.sillas.urna += req.sillas.urna; totales.sillas.mamparas += req.sillas.mamparas;
          totales.materialIne.canceles += req.materialIne.canceles; totales.materialIne.mamparas += req.materialIne.mamparas; totales.materialIne.marcadorasCredenciales += req.materialIne.marcadorasCredenciales; totales.materialIne.liquidosIndelebles += req.materialIne.liquidosIndelebles; totales.materialIne.marcadoresBoletas += req.materialIne.marcadoresBoletas; totales.materialIne.urnasFederales += req.materialIne.urnasFederales;
          totales.materialOpl.urnasLocales += req.materialOpl.urnasLocales; totales.materialOpl.basesPortaUrna += req.materialOpl.basesPortaUrna; totales.materialOpl.cancelPorCasilla += req.materialOpl.cancelPorCasilla;
      });
      return totales;
  }, [todasLasCasillasEquipamiento, mamparasPorCasilla, equipConfig]);

  const paqueteMampara = useMemo(() => calcularEquipamientoCasilla(equipConfig.totalElecciones, true, equipConfig), [equipConfig]);
  const paqueteCancel = useMemo(() => calcularEquipamientoCasilla(equipConfig.totalElecciones, false, equipConfig), [equipConfig]);

  const costoRentaMobiliario = useMemo(() => {
      const precioMesa = parseFloat(equipConfig.precioMesa) || 0;
      const precioSilla = parseFloat(equipConfig.precioSilla) || 0;
      return {
          precioMesa, precioSilla,
          totalMesas: equipamientoDistrital.mobiliario.tablonesMesas * precioMesa,
          totalSillas: equipamientoDistrital.sillas.total * precioSilla,
          total: (equipamientoDistrital.mobiliario.tablonesMesas * precioMesa) + (equipamientoDistrital.sillas.total * precioSilla),
      };
  }, [equipamientoDistrital, equipConfig.precioMesa, equipConfig.precioSilla]);

  useEffect(() => {
    let unsubscribe = () => {};
    if (isCloudEnabled && auth) {
      const initAuth = async () => {
        try {
          if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) await signInWithCustomToken(auth, __initial_auth_token);
          else await signInAnonymously(auth);
        } catch (err) { console.error("Auth:", err); }
      };
      initAuth();
      unsubscribe = onAuthStateChanged(auth, setUser);
    } else { setUser({ uid: 'local-user' }); }

    const lastDistrictStr = localStorage.getItem('proyector_last_district');
    if (lastDistrictStr) {
        try {
            const parsedDistrict = JSON.parse(lastDistrictStr);
            const numNormalizado = normalizarDistrito(parsedDistrict.numero) || parsedDistrict.numero;
            if (numNormalizado !== parsedDistrict.numero) parsedDistrict.numero = numNormalizado;
            setDistritoInfo(parsedDistrict);
            setCabeceraDistrital(localStorage.getItem(`proyector_cabecera_D${parsedDistrict.numero}`) || CABECERAS_DISTRITALES_MEXICO[parsedDistrict.numero] || "");
            cargarUbicacionDeDistrito(parsedDistrict.numero);
            // El padrón nunca se recuerda entre sesiones: siempre hay que volver a cargarlo.
        } catch (e) { setView('welcome'); }
    }
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && !window.XLSX) {
      const script = document.createElement('script');
      script.src = "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js";
      script.async = true; 
      script.onload = () => setIsXlsxLibLoading(false);
      document.head.appendChild(script);
    } else if (window.XLSX) {
      setIsXlsxLibLoading(false);
    }
  }, []);

  useEffect(() => {
    const cargarAutoTable = () => {
      const script2 = document.createElement('script');
      script2.src = "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.js";
      script2.async = true;
      script2.onload = () => setIsPdfLibLoading(false);
      document.head.appendChild(script2);
    };
    if (typeof window !== 'undefined' && !window.jspdf) {
      const script1 = document.createElement('script');
      script1.src = "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js";
      script1.async = true;
      script1.onload = cargarAutoTable;
      document.head.appendChild(script1);
    } else if (window.jspdf) {
      cargarAutoTable();
    }
  }, []);

  useEffect(() => {
    fetch('./src/data/localidades.json')
      .then(r => r.ok ? r.json() : {})
      .then(data => setCatalogoLocalidades(data))
      .catch(() => setCatalogoLocalidades({}));
  }, []);

  // Nombre oficial de la localidad (catálogo INE fijo, Estado de México) para un municipio+localidad dados.
  const nombreLocalidad = (municipio, localidad) => {
    const key = `${Number(municipio)}-${Number(localidad)}`;
    return catalogoLocalidades[key] || '';
  };

  useEffect(() => {
    if (form.rol === 'alimentadora') {
        const destinoValido = sedesActivas.some(s => String(s.uid) === String(form.casillaUidDestino));
        if (!destinoValido) {
            // Al auto-elegir un destino también se fija su sección — el Paso 3 (Sección
            // "fija") y el listado de localidades dependen de que ambos queden sincronizados.
            const primera = sedesActivas.length > 0 ? sedesActivas[0] : null;
            setForm(prev => ({ ...prev, casillaUidDestino: primera ? String(primera.uid) : "", seccionOrigen: primera ? String(primera.sede.seccion) : "" }));
        }
    }
  }, [form.rol, sedesActivas, form.casillaUidDestino]);

  useEffect(() => {
    if (!isCloudEnabled || !db || !user || !distritoInfo.numero || rawElectoralData.length === 0 || view === 'welcome' || view === 'upload') {
        if (!isCloudEnabled) setSyncStatus('offline'); return;
    }
    
    const normalize = (val) => String(val).trim().padStart(4, '0');
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoInfo.numero}`);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists() && !isLocalActionActive.current) {
        try {
          const data = docSnap.data();
          // Todo lo del distrito EXCEPTO el padrón viaja por la nube (Diseño, Ubicación,
          // Equipamiento y Folios). El padrón (rawElectoralData) se queda siempre local.
          const remoto = {
            casillas: data.casillas || [],
            domicilios: data.domicilios || {},
            ubicacionCasillas: data.ubicacionCasillas || {},
            equipConfig: data.equipConfig || DEFAULT_EQUIP_CONFIG,
            mamparasPorCasilla: data.mamparasPorCasilla || {},
            basicaSedePorSeccion: data.basicaSedePorSeccion || {},
            folioConfig: data.folioConfig || DEFAULT_FOLIO_CONFIG,
            fechaCorte: data.fechaCorte || "",
            cabeceraDistrital: data.cabeceraDistrital || "",
            reporteDiferenciaProyeccion: data.reporteDiferenciaProyeccion || null,
            comparativo2024Base: data.comparativo2024Base || null,
            historialCambiosDomicilio: data.historialCambiosDomicilio || [],
            seccionesAsignadas: data.seccionesAsignadas || {},
            manzanasEnCeroRepo: ordenarObjeto(data.manzanasEnCeroRepo || {}),
          };
          const cloudJson = JSON.stringify(remoto);

          if (cloudJson !== lastSavedJson.current) {
            const vinculadas = remoto.casillas.map(c => {
              const isEspecial = String(c.tipo).startsWith('S');
              if (isEspecial) return { uid: c.uid, tipo: c.tipo, sede: { seccion: c.sedeRef.s }, alimentadoras: [] };

              // Lo que no viene en este padrón se conserva en 0 (nunca se borra del armado al cargar).
              const sede = rawElectoralData.find(m => normalize(m.seccion) === normalize(c.sedeRef.s) && normalize(m.localidad) === normalize(c.sedeRef.l) && normalize(m.manzana) === normalize(c.sedeRef.m)) || manzanaFaltante(c.sedeRef.s, c.sedeRef.l, c.sedeRef.m);
              const alimentadoras = (c.alimentadorasRefs || []).map(ref => rawElectoralData.find(m => normalize(m.seccion) === normalize(ref.s) && normalize(m.localidad) === normalize(ref.l) && normalize(m.manzana) === normalize(ref.m)) || manzanaFaltante(ref.s, ref.l, ref.m));
              return { uid: c.uid, tipo: c.tipo, sede, alimentadoras };
            }).filter(Boolean);

            lastSavedJson.current = cloudJson;
            setCasillasGlobales(vinculadas);
            setDomicilios(remoto.domicilios);
            setUbicacionCasillas(remoto.ubicacionCasillas);
            setEquipConfig({ ...DEFAULT_EQUIP_CONFIG, ...remoto.equipConfig });
            setMamparasPorCasilla(remoto.mamparasPorCasilla);
            setBasicaSedePorSeccion(remoto.basicaSedePorSeccion);
            setSeccionesAsignadas(remoto.seccionesAsignadas);
            setRepoCeros(remoto.manzanasEnCeroRepo);
            setFolioConfig({ ...DEFAULT_FOLIO_CONFIG, ...remoto.folioConfig });
            setFechaCorte(remoto.fechaCorte);
            if (remoto.cabeceraDistrital) setCabeceraDistrital(remoto.cabeceraDistrital);
            if (remoto.reporteDiferenciaProyeccion) setReporteDiferenciaProyeccion(remoto.reporteDiferenciaProyeccion);
            if (remoto.comparativo2024Base) setComparativo2024Base(remoto.comparativo2024Base);
            if (remoto.historialCambiosDomicilio.length > 0) setHistorialCambiosDomicilio(remoto.historialCambiosDomicilio);
          }
        } catch (err) { console.error("Error leyendo de Firestore", err); }
      }
      setIsInitialLoadFinished(true);
      setSyncStatus('synced');
    }, (err) => { setSyncStatus('error'); });

    return () => unsubscribe();
  }, [user, distritoInfo.numero, rawElectoralData.length, view]);

  // Vacía la cola de guardado uno a la vez (nunca dos setDoc en paralelo). Si mientras se estaba
  // guardando ya se encoló algo más nuevo (pendingSaveRef), lo manda enseguida después, en vez de
  // esperar otro debounce — así el guardado que gana siempre es el más reciente, nunca uno viejo
  // que iba más lento por mala señal.
  const flushPendingSave = async () => {
    if (!pendingSaveRef.current || isSavingRef.current) return;
    isSavingRef.current = true;
    setSyncStatus('saving');
    while (pendingSaveRef.current) {
      const { payload, currentJson, distrito, distritoNumero } = pendingSaveRef.current;
      pendingSaveRef.current = null;
      try {
        const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'maquetas', `distrito_${distritoNumero}`);
        await setDoc(docRef, { distrito, ...payload, updatedAt: new Date().toISOString() });
        lastSavedJson.current = currentJson;
        setSyncStatus('synced');
      } catch (err) { setSyncStatus('error'); }
    }
    isSavingRef.current = false;
    // Se ancla la generación al momento real en que se terminó de guardar (no a cuando se
    // programó este guardado): si para entonces ya hay una edición más nueva en curso, no se
    // libera el seguro — esa edición se encarga de liberarlo cuando a ella le toque.
    const generacionAlTerminar = saveGenerationRef.current;
    setTimeout(() => { if (saveGenerationRef.current === generacionAlTerminar) isLocalActionActive.current = false; }, 300);
  };

  useEffect(() => {
    if (!isCloudEnabled || !db || !user || !distritoInfo.numero || !isInitialLoadFinished) return;

    const currentRefs = casillasGlobales.map(c => {
      if (String(c.tipo).startsWith('S')) return { tipo: c.tipo, uid: c.uid, sedeRef: { s: c.sede.seccion } };
      return {
        tipo: c.tipo, uid: c.uid,
        sedeRef: { s: c.sede.seccion, l: c.sede.localidad, m: c.sede.manzana },
        alimentadorasRefs: (c.alimentadoras || []).map(a => ({ s: a.seccion, l: a.localidad, m: a.manzana }))
      };
    });

    const payload = {
      casillas: currentRefs,
      domicilios,
      ubicacionCasillas,
      equipConfig,
      mamparasPorCasilla,
      basicaSedePorSeccion,
      folioConfig,
      fechaCorte,
      cabeceraDistrital,
      reporteDiferenciaProyeccion,
      comparativo2024Base,
      historialCambiosDomicilio,
      seccionesAsignadas,
      manzanasEnCeroRepo: repoCeros,
    };
    const currentJson = JSON.stringify(payload);
    if (currentJson === lastSavedJson.current) return;

    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    isLocalActionActive.current = true;
    saveGenerationRef.current++;
    pendingSaveRef.current = { payload, currentJson, distrito: distritoInfo, distritoNumero: distritoInfo.numero };

    unlockTimerRef.current = setTimeout(() => { flushPendingSave(); }, 1500);

    return () => clearTimeout(unlockTimerRef.current);
  }, [casillasGlobales, domicilios, ubicacionCasillas, equipConfig, mamparasPorCasilla, basicaSedePorSeccion, folioConfig, fechaCorte, cabeceraDistrital, reporteDiferenciaProyeccion, comparativo2024Base, historialCambiosDomicilio, seccionesAsignadas, repoCeros, distritoInfo.numero, user, isInitialLoadFinished]);

  useEffect(() => {
    if (view === 'welcome') {
        const fetchDashboard = async () => {
            setDashboardData(prev => ({...prev, loading: true}));
            let cloudDistricts = [];
            if (isCloudEnabled && db && user && user.uid !== 'local-user') {
                try {
                    const maquetasRef = collection(db, 'artifacts', appId, 'public', 'data', 'maquetas');
                    const snap = await getDocs(maquetasRef);
                    // Normaliza cada id ("1", "01", "0001"…) a su forma canónica antes de listar, para
                    // que un mismo distrito con documentos duplicados en Firestore (herencia de antes
                    // de la normalización) no aparezca dos veces en el Directorio de Proyectos.
                    const idsNormalizados = snap.docs.map(d => normalizarDistrito(d.id.replace('distrito_', '')) || d.id.replace('distrito_', ''));
                    cloudDistricts = [...new Set(idsNormalizados)].sort((a, b) => Number(a) - Number(b));
                } catch (e) { console.warn("No se pudieron cargar los distritos de la nube.", e); }
            }
            setDashboardData({ loading: false, cloud: cloudDistricts });
        };
        fetchDashboard();
    }
  }, [view, user]);

  const renderEquipamiento = () => (
    <div className="lg:col-span-12 overflow-y-auto p-10 text-left">
      <div className="max-w-7xl mx-auto space-y-8 pb-24">

        <div className="relative overflow-hidden p-8 rounded-[2.5rem] bg-oxford-600 text-white shadow-xl">
            <div className="flex items-center gap-6">
                <div className="p-4 rounded-2xl bg-white/20 shadow-inner ring-1 ring-beige-300/30">
                    <Box className="w-8 h-8 text-white" />
                </div>
                <div>
                    <p className="text-xs font-black uppercase tracking-[0.4em] text-beige-200">
                        Proyección Logística (Modelo de Casilla Única INE · PEC 2026-2027)
                    </p>
                    <h4 className="text-3xl font-black tracking-tight mt-1 text-white">Módulo de Equipamiento</h4>
                </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-6 pt-6 border-t border-white/20">
                <div className="text-center sm:text-left">
                    <p className="text-[10px] font-bold text-pink-200 uppercase tracking-widest">Básicas / Cont.</p>
                    <p className="text-2xl font-black text-white mt-1">{statsEquipamiento.b_c}</p>
                </div>
                <div className="text-center sm:text-left">
                    <p className="text-[10px] font-bold text-pink-200 uppercase tracking-widest">Extraordinarias</p>
                    <p className="text-2xl font-black text-white mt-1">{statsEquipamiento.extra}</p>
                </div>
                <div className="text-center sm:text-left">
                    <p className="text-[10px] font-bold text-pink-200 uppercase tracking-widest">Especiales</p>
                    <p className="text-2xl font-black text-white mt-1">{statsEquipamiento.esp}</p>
                </div>
            </div>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 w-fit flex-wrap">
            {[
                { key: 'config', label: 'Configuración de la Elección', icon: Settings2 },
                { key: 'paquetes', label: 'Paquete Unitario por Casilla', icon: Layers },
                { key: 'asignacion', label: 'Asignación Cancel/Mampara', icon: CheckCircle2 },
                { key: 'volumen', label: 'Volumen Total Requerido', icon: Box },
            ].map(tab => {
                const Icon = tab.icon;
                const isActive = equipTab === tab.key;
                return (
                    <button key={tab.key} onClick={() => setEquipTab(tab.key)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all cursor-pointer ${isActive ? 'bg-violet-600 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-white'}`}>
                        <Icon className="w-3.5 h-3.5" /> {tab.label}
                    </button>
                );
            })}
        </div>

        {/* CONTROLES PRINCIPALES (Configuración + Representaciones + Mobiliario, fusionados) */}
        {equipTab === 'config' && (
        <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-300 overflow-hidden">
            <div className="px-6 pt-6 pb-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest block mb-2">Base de Proyección</label>
                    <div className="flex bg-slate-100 p-1 rounded-xl w-max border border-slate-200">
                        <button onClick={() => setEquipConfig({...equipConfig, modoProyeccion: 'padron'})} className={`px-6 py-2 rounded-lg text-sm font-black uppercase transition-colors ${equipConfig.modoProyeccion === 'padron' ? 'bg-white text-pink-600 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-700'}`}>Padrón</button>
                        <button onClick={() => setEquipConfig({...equipConfig, modoProyeccion: 'lista'})} className={`px-6 py-2 rounded-lg text-sm font-black uppercase transition-colors ${equipConfig.modoProyeccion === 'lista' ? 'bg-white text-slate-800 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-700'}`}>Lista Nominal</button>
                    </div>
                    <p className="text-xs text-slate-400 mt-2">Afecta el total de casillas estimadas (Actualmente: {statsEquipamiento.total} casillas).</p>
                </div>
                <div className="flex flex-col items-center text-center">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest block mb-2">Total de Elecciones a realizar</label>
                    <div className="w-32 bg-slate-100 border-2 border-slate-200 rounded-lg px-3 py-2 text-sm font-black text-center text-slate-600 flex items-center justify-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-slate-400" /> {equipConfig.totalElecciones}
                    </div>
                    <p className="text-xs text-slate-400 mt-2 max-w-[220px]">Edomex 2027: 3 (Dip. Federales, Dip. Locales, Ayuntamientos). Fijo — por ahora no es posible que cambie el número de elecciones.</p>
                </div>
                <div className="flex flex-col items-center text-center">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest block mb-2">Editar Configuración</label>
                    <button onClick={() => setConfigEquipoBloqueada(!configEquipoBloqueada)} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-black uppercase shadow-sm transition-all ${configEquipoBloqueada ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'}`}>
                        {configEquipoBloqueada ? <><Lock className="w-4 h-4" /> Bloqueado</> : <><Unlock className="w-4 h-4" /> Desbloqueado</>}
                    </button>
                    <p className="text-xs text-slate-400 mt-2">{configEquipoBloqueada ? 'Toca para desbloquear y editar' : 'Toca para bloquear de nuevo'}</p>
                </div>
            </div>

            <div className="mt-8 pt-6 border-t-2 border-slate-100">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 flex items-center gap-2 mb-4"><Users className="w-4 h-4 text-beige-600" /> Representaciones y Elecciones Locales</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Partidos Nacionales</label>
                        {configEquipoBloqueada ? (
                            <div className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-black text-slate-600">{equipConfig.numPartidosNacionales}</div>
                        ) : (
                            <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={equipConfig.numPartidosNacionales} onChange={e => setEquipConfig({...equipConfig, numPartidosNacionales: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">2 sillas c/u. Nota: 8 PPN con registro (Acuerdos INE/CG344/2026 e INE/CG347/2026).</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Partidos Locales</label>
                        {configEquipoBloqueada ? (
                            <div className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-black text-slate-600">{equipConfig.numPartidosLocales}</div>
                        ) : (
                            <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={equipConfig.numPartidosLocales} onChange={e => setEquipConfig({...equipConfig, numPartidosLocales: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">2 PPL con registro vigente en Edomex: PRD (local desde 2024) y Podemos (nuevo, 2026) — corte agosto 2026.</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Sillas x Partido Local</label>
                        {configEquipoBloqueada ? (
                            <div className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-black text-slate-600">{equipConfig.sillasPorPartidoLocal}</div>
                        ) : (
                            <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={equipConfig.sillasPorPartidoLocal} onChange={e => setEquipConfig({...equipConfig, sillasPorPartidoLocal: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">Modelo INE 2026-2027: 1 silla (solo puede estar una representación local a la vez en casilla)</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Elecciones Locales (urnas OPL)</label>
                        {configEquipoBloqueada ? (
                            <div className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-black text-slate-600">{equipConfig.numEleccionesLocales}</div>
                        ) : (
                            <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={equipConfig.numEleccionesLocales} onChange={e => setEquipConfig({...equipConfig, numEleccionesLocales: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">Edomex: Dip. Locales + Ayuntamientos = 2</p>
                    </div>
                </div>
            </div>

            <div className="mt-8 pt-6 border-t-2 border-slate-100">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 flex items-center gap-2 mb-4"><LayoutGrid className="w-4 h-4 text-beige-600" /> Equipamiento Mobiliario</h3>
                <div className="border-2 p-4 rounded-2xl bg-slate-50 border-slate-200 max-w-md">
                    <p className="text-[11px] text-slate-500 mb-3">Check para cambiar mesa para urna(s) por silla.</p>
                    <div className="flex items-center justify-between mb-3 pb-3 border-b-2 border-slate-200">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={equipConfig.sillasParaUrna} onChange={(e) => setEquipConfig({...equipConfig, sillasParaUrna: e.target.checked})} className="w-5 h-5 text-pink-600 rounded border-slate-300 focus:ring-pink-500 cursor-pointer" />
                            <span className="text-sm font-black uppercase text-slate-700">Usar Silla para Urna</span>
                        </label>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="flex-1">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Cantidad por Casilla (Default INE: {paqueteMampara.mobiliario.tablonesMesas})</label>
                            <div className="flex items-center gap-2">
                                <input type="number" min="0" disabled={configEquipoBloqueada} placeholder="Automático (INE)" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed" value={equipConfig.mobiliarioPorCasilla} onChange={e => setEquipConfig({...equipConfig, mobiliarioPorCasilla: e.target.value})} />
                                {!configEquipoBloqueada && equipConfig.mobiliarioPorCasilla !== '' && (
                                    <button onClick={() => setEquipConfig({...equipConfig, mobiliarioPorCasilla: ''})} title="Restaurar a default" className="bg-slate-200 p-2 rounded-xl hover:bg-slate-300 transition-colors text-slate-600"><RotateCcw className="w-4 h-4" /></button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            </div>
        </div>
        )}

        {/* PAQUETE UNITARIO POR CASILLA */}
        {equipTab === 'paquetes' && (
        <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-300 overflow-hidden">
            <div className="px-6 pt-6 pb-6">
        <p className="text-[11px] text-slate-500 uppercase tracking-wider font-bold mb-4">Proyección base por casilla (todas parten con mampara)</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* MOBILIARIO */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border-2 border-slate-300 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-2 h-full bg-pink-500"></div>
                <h3 className="text-base font-black uppercase text-slate-800 mb-4">Mobiliario</h3>

                <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="bg-slate-50 p-5 rounded-xl border-2 border-slate-200 text-center">
                        <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">Tablones/Mesas</p>
                        <p className="text-3xl font-black text-slate-900">{paqueteMampara.mobiliario.tablonesMesas}</p>
                    </div>
                    <div className="bg-slate-50 p-5 rounded-xl border-2 border-slate-200 text-center">
                        <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">Sillas</p>
                        <p className="text-3xl font-black text-slate-900">{paqueteMampara.sillas.total}</p>
                    </div>
                </div>
                <p className="text-[10px] text-pink-600 mt-3 font-bold">Desglose sillas: FMDCU {paqueteMampara.sillas.fmdcu} · RPP Nacionales {paqueteMampara.sillas.nacionales} · RPP Locales {paqueteMampara.sillas.locales} · Mamparas {paqueteMampara.sillas.mamparas}{equipConfig.sillasParaUrna && ` · Urna ${paqueteMampara.sillas.urna}`}</p>

                {/* PRECIOS DE RENTA — oculto por default, solo se muestra tras dar click al candado */}
                <div className="mt-4 pt-4 border-t-2 border-slate-100">
                    <button onClick={() => setPreciosRentaDesbloqueado(v => !v)} className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors ${preciosRentaDesbloqueado ? 'text-emerald-600 hover:text-emerald-700' : 'text-slate-400 hover:text-pink-600'}`}>
                        {preciosRentaDesbloqueado ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        Precios de Renta {preciosRentaDesbloqueado ? '· click para ocultar' : '· click para mostrar'}
                    </button>
                    {preciosRentaDesbloqueado && (
                        <div className="grid grid-cols-2 gap-4 mt-3">
                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Renta / Mesa</label>
                                <div className="flex items-center bg-white border-2 border-slate-200 rounded-xl px-3 focus-within:ring-2 focus-within:ring-pink-500">
                                    <span className="text-slate-400 font-black text-sm">$</span>
                                    <input type="number" min="0" step="0.01" placeholder="0.00" className="w-full bg-transparent px-2 py-2 text-sm font-bold outline-none text-slate-800" value={equipConfig.precioMesa} onChange={e => setEquipConfig({...equipConfig, precioMesa: e.target.value})} />
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Renta / Silla</label>
                                <div className="flex items-center bg-white border-2 border-slate-200 rounded-xl px-3 focus-within:ring-2 focus-within:ring-pink-500">
                                    <span className="text-slate-400 font-black text-sm">$</span>
                                    <input type="number" min="0" step="0.01" placeholder="0.00" className="w-full bg-transparent px-2 py-2 text-sm font-bold outline-none text-slate-800" value={equipConfig.precioSilla} onChange={e => setEquipConfig({...equipConfig, precioSilla: e.target.value})} />
                                </div>
                            </div>
                            <p className="col-span-2 text-[10px] text-slate-400">Se usan para calcular el costo total de renta de mobiliario en "Volumen Total Requerido" y en el Excel exportado.</p>
                        </div>
                    )}
                </div>
            </div>

            {/* MATERIAL ELECTORAL */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border-2 border-slate-300 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-2 h-full bg-oxford-500"></div>
                <h3 className="text-base font-black uppercase text-slate-800 mb-4">Material Electoral</h3>

                <div className="bg-beige-100 p-4 rounded-xl border-2 border-beige-300 mb-4">
                    <p className="text-[10px] text-pink-600 font-black uppercase tracking-widest mb-2 border-b-2 border-beige-300 pb-1">Aporta INE</p>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <p className="text-[9px] text-beige-600 font-black uppercase tracking-widest mb-1.5">Con Mampara</p>
                            <ul className="text-sm text-slate-600 font-bold space-y-1.5">
                                <li>Mamparas: <span className="text-slate-900 ml-1">{paqueteMampara.materialIne.mamparas}</span></li>
                                <li>Urna Fed: <span className="text-slate-900 ml-1">{paqueteMampara.materialIne.urnasFederales}</span></li>
                                <li>Liq. Indeleble: <span className="text-slate-900 ml-1">{paqueteMampara.materialIne.liquidosIndelebles}</span></li>
                                <li>Marc. Boleta: <span className="text-slate-900 ml-1">{paqueteMampara.materialIne.marcadoresBoletas}</span></li>
                                <li>Marc. Cred.: <span className="text-slate-900 ml-1">{paqueteMampara.materialIne.marcadorasCredenciales}</span></li>
                            </ul>
                        </div>
                        <div className="border-l-2 border-beige-300 pl-4">
                            <p className="text-[9px] text-beige-600 font-black uppercase tracking-widest mb-1.5">Con Cancel</p>
                            <ul className="text-sm text-slate-600 font-bold space-y-1.5">
                                <li>Cancel: <span className="text-slate-900 ml-1">{paqueteCancel.materialIne.canceles}</span></li>
                                <li>Urna Fed: <span className="text-slate-900 ml-1">{paqueteCancel.materialIne.urnasFederales}</span></li>
                                <li>Liq. Indeleble: <span className="text-slate-900 ml-1">{paqueteCancel.materialIne.liquidosIndelebles}</span></li>
                                <li>Marc. Boleta: <span className="text-slate-900 ml-1">{paqueteCancel.materialIne.marcadoresBoletas}</span></li>
                                <li>Marc. Cred.: <span className="text-slate-900 ml-1">{paqueteCancel.materialIne.marcadorasCredenciales}</span></li>
                            </ul>
                        </div>
                    </div>
                </div>
                <div className="bg-pink-600 p-4 rounded-xl border-2 border-pink-800">
                    <p className="text-[10px] text-white font-black uppercase tracking-widest mb-2 border-b-2 border-pink-800 pb-1">Aporta OPL / IEEM</p>
                    <ul className="text-sm text-slate-300 font-bold space-y-1.5 grid grid-cols-2">
                        <li>Urnas Locales: <span className="text-white ml-1">{paqueteMampara.materialOpl.urnasLocales}</span></li>
                        <li>Base Porta Urna: <span className="text-white ml-1">{paqueteMampara.materialOpl.basesPortaUrna}</span></li>
                        <li>Cancel IEEM: <span className="text-white ml-1">{paqueteMampara.materialOpl.cancelPorCasilla}</span></li>
                    </ul>
                </div>
            </div>
        </div>
            </div>
        </div>
        )}

        {/* ASIGNACIÓN MODULAR (CANCEL VS MAMPARA POR CASILLA) */}
        {equipTab === 'asignacion' && (
        <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-300 overflow-hidden">
          <div className="px-6 pt-6 pb-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
              <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Todas las casillas parten con mampara por default. Marca aquí las excepciones que llevarán cancel.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                  {/* BOTONES DE RESPALDO DE EQUIPAMIENTO */}
                  <div className="flex gap-2 mr-2 pr-2 border-r border-slate-200">
                       <button onClick={exportarRespaldoEquipamiento} className="text-xs font-black uppercase tracking-wider bg-violet-600 hover:from-oxford-500 hover:to-oxford-700 text-white px-4 py-2.5 rounded-xl transition-colors flex items-center gap-1.5 shadow-md"><Save className="w-4 h-4" /> Respaldo</button>
                       <label className="text-xs font-black uppercase tracking-wider bg-white hover:bg-slate-50 text-slate-700 px-4 py-2.5 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer border-2 border-slate-200"><FileUp className="w-4 h-4" /> Cargar<input type="file" className="hidden" accept=".json" onChange={importarRespaldoEquipamiento} /></label>
                  </div>
                  {/* BOTONES DE ASIGNACIÓN RÁPIDA */}
                  <button onClick={() => marcarTodasMamparas('cancel')} className="text-xs font-black uppercase tracking-wider bg-white border-2 border-slate-200 hover:bg-slate-50 text-slate-700 px-5 py-2.5 rounded-xl transition-colors shadow-sm">Todas con Cancel</button>
                  <button onClick={() => marcarTodasMamparas('mampara')} className="text-xs font-black uppercase tracking-wider bg-pink-600 hover:bg-pink-800 text-white px-5 py-2.5 rounded-xl transition-colors shadow-md">Todas con Mampara</button>
              </div>
          </div>
          <div className="mb-4">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">Seleccionar por Sección (marca la sección completa, casilla por casilla se ajusta abajo)</p>
              <div className="flex flex-wrap gap-2 max-h-[140px] overflow-y-auto p-3 bg-slate-50 rounded-2xl border-2 border-slate-200 shadow-inner custom-scrollbar">
                  {seccionesParaAsignacion.map(g => {
                      const seleccionadas = g.ids.filter(id => seleccionAsignacion.includes(id)).length;
                      const todasSeleccionadas = seleccionadas === g.ids.length;
                      const algunaSeleccionada = seleccionadas > 0 && !todasSeleccionadas;
                      return (
                          <button key={g.seccion} onClick={() => {
                              setSeleccionAsignacion(prev => todasSeleccionadas ? prev.filter(id => !g.ids.includes(id)) : [...new Set([...prev, ...g.ids])]);
                          }} className={`px-3 py-1.5 rounded-full text-[11px] font-black uppercase border-2 transition-colors ${todasSeleccionadas ? 'bg-pink-600 border-pink-700 text-white' : algunaSeleccionada ? 'bg-white border-pink-400 text-pink-600' : 'bg-white border-slate-200 text-slate-600 hover:border-beige-400'}`}>
                              SEC {f4(g.seccion)} ({g.ids.length}){algunaSeleccionada && ` · ${seleccionadas}/${g.ids.length}`}
                          </button>
                      );
                  })}
              </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="relative max-w-xs w-full">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="text" placeholder="Buscar secciones (ej. 33, 35, 40)..." className="pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-full focus:ring-2 focus:ring-pink-500 shadow-sm text-slate-800" value={busquedaAsignacion} onChange={e => setBusquedaAsignacion(e.target.value)} />
              </div>
              <button onClick={() => {
                  const idsVisibles = casillasAsignacionFiltradas.map(c => c.id);
                  const todasYaSeleccionadas = idsVisibles.length > 0 && idsVisibles.every(id => seleccionAsignacion.includes(id));
                  setSeleccionAsignacion(prev => todasYaSeleccionadas ? prev.filter(id => !idsVisibles.includes(id)) : [...new Set([...prev, ...idsVisibles])]);
              }} className="text-xs font-black uppercase tracking-wider bg-white border-2 border-slate-200 hover:bg-slate-50 text-slate-700 px-4 py-2 rounded-xl transition-colors shadow-sm">
                  {casillasAsignacionFiltradas.length > 0 && casillasAsignacionFiltradas.every(c => seleccionAsignacion.includes(c.id)) ? 'Quitar visibles de la selección' : `Sumar visibles a la selección (${casillasAsignacionFiltradas.length})`}
              </button>
              {busquedaAsignacion.trim() !== '' && <button onClick={() => setBusquedaAsignacion('')} className="text-xs font-black uppercase tracking-wider text-slate-400 hover:text-slate-600 px-2 py-2">Limpiar búsqueda</button>}
          </div>
          <p className="text-[10px] text-slate-400 -mt-2 mb-3 font-bold">Escribe varias secciones separadas por coma o espacio (ej. "33, 35 40") y usa "Sumar visibles" para juntarlas todas en tu selección antes de marcarlas.</p>
          <p className="text-[10px] text-slate-400 mb-2 font-bold">Da clic para seleccionar (no cambia nada todavía) — usa "Marcar como Cancel/Mampara" abajo para aplicar.</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 max-h-[300px] overflow-y-auto p-3 bg-slate-50 rounded-2xl border-2 border-slate-200 shadow-inner custom-scrollbar">
              {casillasAsignacionFiltradas.map((c) => {
                  const tipoActual = mamparasPorCasilla[c.id] || 'mampara';
                  const isMampara = tipoActual === 'mampara';
                  const isSeleccionada = seleccionAsignacion.includes(c.id);
                  return (
                      <div key={c.id} className={`relative p-2 rounded-lg border-2 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${isMampara ? 'bg-pink-600 border-pink-800 shadow-sm text-white' : 'bg-white border-slate-300 hover:border-pink-400'} ${isSeleccionada ? 'ring-2 ring-pink-400' : ''}`} onClick={() => setSeleccionAsignacion(prev => prev.includes(c.id) ? prev.filter(x => x !== c.id) : [...prev, c.id])}>
                          <input type="checkbox" className="absolute top-1 left-1 w-3.5 h-3.5 accent-pink-600 pointer-events-none" checked={isSeleccionada} readOnly />
                          <span className={`${isMampara ? 'bg-pink-800 text-white' : 'bg-pink-600 text-white'} px-2 py-0.5 rounded text-[10px] font-black tracking-widest shadow-inner`}>SEC {c.seccion}</span>
                          <span className={`text-sm font-black ${isMampara ? 'text-white' : 'text-slate-800'}`}>{c.nombre}</span>
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${isMampara ? 'bg-pink-800 text-pink-100' : 'bg-slate-100 text-slate-600'}`}>{isMampara ? 'Mampara' : 'Cancel'}</span>
                      </div>
                  );
              })}
          </div>
          {seleccionAsignacion.length > 0 && (
              <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-oxford-500 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-4 z-50">
                  <span className="text-xs font-black uppercase">{seleccionAsignacion.length} casilla(s) seleccionada(s)</span>
                  <button onClick={() => marcarSeleccionAsignacion('cancel')} className="bg-white text-slate-800 hover:bg-slate-100 px-4 py-2 rounded-xl text-xs font-black uppercase">Marcar como Cancel</button>
                  <button onClick={() => marcarSeleccionAsignacion('mampara')} className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-xl text-xs font-black uppercase">Marcar como Mampara</button>
                  <button onClick={() => setSeleccionAsignacion([])} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
              </div>
          )}
          </div>
        </div>
        )}

        {/* VOLUMEN TOTAL DISTRITAL */}
        {equipTab === 'volumen' && (
        <div className="bg-white rounded-[2.5rem] shadow-sm border-2 border-slate-200 overflow-hidden">
          <div className="px-4 sm:px-8 pt-8 pb-8">
        <div className="relative overflow-hidden bg-oxford-600 p-8 rounded-3xl shadow-xl border-b-8 border-pink-500 text-white">
            <div className="flex justify-end mb-6">
                <button onClick={exportarReporteEquipamientoMCU} className="bg-white hover:bg-beige-100 text-oxford-700 px-5 py-3 rounded-2xl text-xs font-black uppercase flex items-center gap-2 shadow-lg active:scale-95 transition-all"><FileText className="w-5 h-5" /> Exportar Reporte Material</button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div>
                    <p className="text-xs font-black uppercase tracking-[0.3em] text-pink-400 mb-4 border-b-2 border-pink-400/30 pb-2">Mobiliario y Sillas</p>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="relative bg-white/5 p-5 rounded-2xl text-center border-2 border-pink-400/30 shadow-sm">
                            <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1">Tablones/Mesas</p>
                            <p className="text-3xl font-black text-white">{equipamientoDistrital.mobiliario.tablonesMesas.toLocaleString()}</p>
                        </div>
                        <div className="relative bg-white/5 p-5 rounded-2xl text-center border-2 border-pink-400/30 shadow-sm">
                            <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1">Sillas</p>
                            <p className="text-3xl font-black text-white">{equipamientoDistrital.sillas.total.toLocaleString()}</p>
                        </div>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-3 font-bold">Desglose sillas: FMDCU {equipamientoDistrital.sillas.fmdcu.toLocaleString()} · RPP Nacionales {equipamientoDistrital.sillas.nacionales.toLocaleString()} · RPP Locales {equipamientoDistrital.sillas.locales.toLocaleString()} · Mamparas {equipamientoDistrital.sillas.mamparas.toLocaleString()}{equipConfig.sillasParaUrna && ` · Urna ${equipamientoDistrital.sillas.urna.toLocaleString()}`}</p>

                    {preciosRentaDesbloqueado && (
                        <div className="relative bg-white/5 p-5 rounded-2xl border-2 border-pink-400/30 shadow-sm mt-4">
                            <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1 flex items-center gap-1.5"><Unlock className="w-3 h-3" /> Costo Total de Renta (Mobiliario)</p>
                            <p className="text-2xl font-black text-white">${costoRentaMobiliario.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                            <p className="text-[10px] text-slate-400 mt-1">Mesas: {equipamientoDistrital.mobiliario.tablonesMesas.toLocaleString()} × ${costoRentaMobiliario.precioMesa.toLocaleString(undefined, { minimumFractionDigits: 2 })} = ${costoRentaMobiliario.totalMesas.toLocaleString(undefined, { minimumFractionDigits: 2 })} · Sillas: {equipamientoDistrital.sillas.total.toLocaleString()} × ${costoRentaMobiliario.precioSilla.toLocaleString(undefined, { minimumFractionDigits: 2 })} = ${costoRentaMobiliario.totalSillas.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                        </div>
                    )}

                    <p className="text-xs font-black uppercase tracking-[0.3em] text-pink-400 mt-6 mb-4 border-b-2 border-pink-400/30 pb-2">Accesibilidad</p>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="relative bg-white/5 p-5 rounded-2xl border-2 border-pink-400/30 flex flex-col justify-center items-center shadow-sm">
                            <span className="text-[10px] font-bold text-slate-300 uppercase text-center mb-1">Mamparas Especiales (por domicilio)</span>
                            <span className="text-2xl font-black text-white">{mamparasAccesibilidadPorDomicilio.total.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-5 rounded-2xl border-2 border-pink-400/30 flex flex-col justify-center items-center shadow-sm">
                            <span className="text-[10px] font-bold text-slate-300 uppercase text-center mb-1">Domicilios Detectados</span>
                            <span className="text-2xl font-black text-white">{mamparasAccesibilidadPorDomicilio.totalDomicilios.toLocaleString()}</span>
                        </div>
                    </div>
                </div>

                <div>
                    <p className="text-xs font-black uppercase tracking-[0.3em] text-pink-400 mb-4 border-b-2 border-pink-400/30 pb-2">Material Electoral — Aporta INE</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Canceles</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.canceles.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Mamparas</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.mamparas.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Urnas Fed</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.urnasFederales.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Marc. Boletas</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.marcadoresBoletas.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Marc. Cred</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.marcadorasCredenciales.toLocaleString()}</span>
                        </div>
                        <div className="relative bg-white/5 p-4 rounded-xl border-2 border-pink-400/30 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-slate-300 uppercase">Líq. Indeleble</span>
                            <span className="text-base font-black text-white">{equipamientoDistrital.materialIne.liquidosIndelebles.toLocaleString()}</span>
                        </div>
                    </div>

                    <p className="text-xs font-black uppercase tracking-[0.3em] text-pink-400 mt-6 mb-4 border-b-2 border-pink-400/30 pb-2">Material Electoral — Aporta OPL / IEEM</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div className="bg-white p-4 rounded-xl border-2 border-beige-400 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-pink-600 uppercase">Urnas Locales</span>
                            <span className="text-base font-black text-oxford-700">{equipamientoDistrital.materialOpl.urnasLocales.toLocaleString()}</span>
                        </div>
                        <div className="bg-white p-4 rounded-xl border-2 border-beige-400 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-pink-600 uppercase">Base P/Urna</span>
                            <span className="text-base font-black text-oxford-700">{equipamientoDistrital.materialOpl.basesPortaUrna.toLocaleString()}</span>
                        </div>
                        <div className="bg-white p-4 rounded-xl border-2 border-beige-400 flex justify-between items-center shadow-sm">
                            <span className="text-[11px] font-bold text-pink-600 uppercase">Cancel IEEM</span>
                            <span className="text-base font-black text-oxford-700">{equipamientoDistrital.materialOpl.cancelPorCasilla.toLocaleString()}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
          </div>
        </div>
        )}

      </div>
    </div>
  );

  const renderProyeccion = () => (
    <div className="lg:col-span-12 overflow-y-auto p-10 text-left bg-slate-50">
      <div className="max-w-7xl mx-auto space-y-8 pb-24 text-left">
          <AlertaConflictosDiseno conflictos={conflictosDiseno} expandido={detalleConflictosAbierto} onToggle={() => setDetalleConflictosAbierto(v => !v)} onExportar={exportarReporteConflictosDiseno} onQuitar={quitarManzanaFaltante} delRepositorio={manzanasDelRepositorio} />

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 w-fit flex-wrap">
              {[
                  { key: 'listado', label: 'Listado de Casillas', icon: ListOrdered },
                  { key: 'resumen', label: 'Resumen Distrital', icon: Calculator },
                  { key: 'folios', label: 'Asignación de Folios', icon: Hash },
                  { key: 'ubicacion', label: 'Tipos de Domicilios de Casillas', icon: Building2 },
              ].map(tab => {
                  const Icon = tab.icon;
                  const isActive = proyeccionTab === tab.key;
                  return (
                      <button key={tab.key} onClick={() => setProyeccionTab(tab.key)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all cursor-pointer ${isActive ? 'bg-violet-600 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-white'}`}>
                          <Icon className="w-3.5 h-3.5" /> {tab.label}
                      </button>
                  );
              })}
          </div>

          {proyeccionTab === 'resumen' && (
          <div className="bg-white rounded-[2.5rem] shadow-sm border-2 border-slate-200 overflow-hidden">
                  <div className="p-8 space-y-6">
                      <div className="relative overflow-hidden p-6 rounded-[2rem] text-white shadow-xl bg-oxford-600">
                          <div className="flex flex-wrap items-center justify-between gap-4 text-left">
                              <div className="flex items-center gap-4 text-left">
                                  <div className="p-4 rounded-2xl bg-white/20 shadow-inner text-left text-white ring-1 ring-beige-300/30">
                                      <Calculator className="w-8 h-8" />
                                  </div>
                                  <div className="text-left">
                                      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-left text-beige-200">Resumen Distrito {f4(distritoInfo.numero)}{fechaCorte ? ` · corte ${fechaCorte}` : ''}</p>
                                      <h4 className="text-3xl font-black tracking-tight mt-0.5 text-left text-white">{totalCasillasDistrito.totalPadron.toLocaleString('es-MX')} casillas <span className="text-lg font-bold not-italic text-beige-200">por padrón · {totalCasillasDistrito.totalLista.toLocaleString('es-MX')} por lista nominal</span></h4>
                                  </div>
                              </div>
                              <button onClick={exportarInformeEjecutivoPDF} className="shrink-0 flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase border border-white/30 transition-all"><FileText className="w-4 h-4" /> Descargar PDF</button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-white/20">
                              {[['Padrón electoral', totalesPadronLista.padron], ['Lista nominal', totalesPadronLista.lista], ['Secciones', sections.length], ['Municipios', totalMunicipios]].map(([l, v]) => (
                                  <div key={l} className="text-center sm:text-left">
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-pink-200">{l}</p>
                                      <p className="text-xl font-black text-white mt-0.5">{Number(v || 0).toLocaleString('es-MX')}</p>
                                  </div>
                              ))}
                          </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-200 px-6 py-5">
                              <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-3">Casillas por tipo</p>
                              <GraficaBarras filas={filasTiposCasilla} series={[{ nombre: 'Por padrón', color: COLORES_GRAFICA.oxford }, { nombre: 'Por lista nominal', color: COLORES_GRAFICA.beige }]} />
                          </div>
                          <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-200 px-6 py-5">
                              <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-3">Casillas por municipio ({municipiosDelDistrito.length})</p>
                              {municipiosDelDistrito.length > 1 ? (
                                  <GraficaBarras filas={[...municipiosDelDistrito].sort((a, b) => b.casillas - a.casillas).map(m => ({ label: m.nombre, valores: [m.casillas], porcentaje: m.porcentaje }))} series={[{ nombre: 'Casillas', color: COLORES_GRAFICA.oxford }]} etiqueta={(f) => `${f.valores[0].toLocaleString('es-MX')} (${f.porcentaje.toFixed(1)}%)`} />
                              ) : municipiosDelDistrito.length === 1 ? (
                                  <div className="h-full flex flex-col items-center justify-center py-6 text-center">
                                      <p className="text-lg font-black text-slate-800 uppercase">{municipiosDelDistrito[0].nombre}</p>
                                      <p className="text-xs font-bold text-slate-500 mt-1">Todo el distrito está en un solo municipio · {municipiosDelDistrito[0].casillas.toLocaleString('es-MX')} casillas</p>
                                  </div>
                              ) : <p className="text-xs font-bold text-slate-400 py-6 text-center">Sin datos de municipio en el padrón.</p>}
                          </div>
                      </div>

                      {comparativo2024 && (
                          <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-200 px-6 py-5">
                              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                                  <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full">Comparativo vs Proceso 2023-2024</p>
                                  <div className="flex flex-wrap gap-2">
                                      <span className="bg-emerald-100 border-2 border-emerald-300 text-emerald-700 px-3 py-1 rounded-full text-[9px] font-black uppercase">+{comparativo2024.seccionesNuevas.length} secciones nuevas</span>
                                      <span className="bg-red-100 border-2 border-red-300 text-red-700 px-3 py-1 rounded-full text-[9px] font-black uppercase">-{comparativo2024.seccionesDesaparecidas.length} secciones desaparecidas</span>
                                  </div>
                              </div>
                              <GraficaBarras
                                  filas={[['Básicas', 'basicas'], ['Contiguas', 'contiguas'], ['Extraordinarias', 'extraordinarias'], ['Extraordinarias contiguas', 'extraordinariasContiguas'], ['Especiales', 'especiales']].map(([label, key]) => ({ label, key, valores: [comparativo2024.conteo2024[key], comparativo2024.conteoActual[key]] }))}
                                  series={[{ nombre: 'Proceso 2023-2024', color: COLORES_GRAFICA.grisMedio }, { nombre: 'Este proceso', color: COLORES_GRAFICA.oxford }]}
                                  etiqueta={(f, i) => i === 0 ? f.valores[0].toLocaleString('es-MX') : `${f.valores[1].toLocaleString('es-MX')} (${comparativo2024.diffs[f.key] > 0 ? '+' : ''}${comparativo2024.diffs[f.key]})`}
                              />
                              {comparativo2024.codigosNoReconocidos.length > 0 && (
                                  <div className="mt-4 bg-amber-50 border-2 border-amber-300 rounded-xl px-4 py-3 flex items-start gap-2">
                                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                      <p className="text-xs font-bold text-amber-800">{comparativo2024.codigosNoReconocidos.length} código(s) de casilla del archivo 2023-2024 no se reconocieron y no entraron en el conteo por tipo.</p>
                                  </div>
                              )}
                              <div className="mt-5 pt-4 border-t-2 border-slate-100">
                                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                                      <div>
                                          <p className="text-sm font-black uppercase text-slate-700">Secciones que aumentan casillas: 2024 vs 2026</p>
                                          {comparativoSecciones2024 && <p className="text-xs font-bold text-slate-500 mt-0.5">{comparativoSecciones2024.aumentaron.length} sección(es) con {comparativoSecciones2024.casillasDeMas} casilla(s) más que en 2024 · contando por casilla el mayor entre padrón y lista, como la Proyección Oficial</p>}
                                          <p className="text-[10px] font-bold text-slate-400 mt-0.5">{base2024 ? `2024 según la Base 2024 “${base2024.archivo}” (cargada el ${new Date(base2024.cargadoEn).toLocaleDateString('es-MX')})` : '2024 según el último “Importar Listado SUC”. Para fijarlo, carga la Base 2024 en Proyección → Tipos de Domicilios.'}</p>
                                      </div>
                                      {comparativoSecciones2024 && <button onClick={exportarAumentosCasillas2024} className="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl text-[10px] font-black uppercase flex items-center gap-2 active:scale-95 transition-all"><FileSpreadsheet className="w-4 h-4" /> Excel por sección y municipio</button>}
                                  </div>
                                  {!comparativoSecciones2024 ? (
                                      <p className="text-xs font-bold text-slate-500">Para ver este reporte carga tu Listado de Ubicación de Casillas 2023-2024 en Proyección → Tipos de Domicilios → “Cargar base 2024”.</p>
                                  ) : comparativoSecciones2024.aumentaron.length === 0 ? (
                                      <p className="text-xs font-bold text-slate-500">Ninguna sección tiene más casillas que en 2024.</p>
                                  ) : (
                                      <div className="max-h-72 overflow-y-auto custom-scrollbar border-2 border-slate-100 rounded-xl">
                                          <table className="w-full text-xs">
                                              <thead className="sticky top-0 bg-slate-100 text-slate-600 text-[10px] uppercase">
                                                  <tr><th className="p-2 text-left">Municipio</th><th className="p-2 text-left">Sección</th><th className="p-2 text-center">2024</th><th className="p-2 text-center">2026</th><th className="p-2 text-center">Aumento</th></tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100 font-bold">
                                                  {comparativoSecciones2024.aumentaron.map(f => (
                                                      <tr key={f.seccion}>
                                                          <td className="p-2 text-slate-600">{f.mun} · {f.municipio}</td>
                                                          <td className="p-2 text-slate-800">{f.seccion}{f.estado === 'Sección nueva' && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-black uppercase">Nueva</span>}</td>
                                                          <td className="p-2 text-center text-slate-500">{f.t24}</td>
                                                          <td className="p-2 text-center text-slate-800">{f.t26}</td>
                                                          <td className="p-2 text-center"><span className="px-2 py-0.5 rounded-full bg-beige-100 text-slate-800 font-black">+{f.diferencia}</span></td>
                                                      </tr>
                                                  ))}
                                              </tbody>
                                          </table>
                                      </div>
                                  )}
                              </div>
                          </div>
                      )}

                      <div className="bg-white rounded-3xl shadow-sm border-2 border-beige-300 px-6 py-5">
                          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                              <div>
                                  <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full">Versiones de la proyección · Extraordinarias</p>
                                  <p className="text-[11px] font-bold text-slate-400 mt-0.5">Cada versión congela las cifras del padrón cargado al guardarla. Para meses anteriores usa "Agregar corte anterior" con el Excel de ese padrón.</p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                  <button onClick={() => setModalGuardarVersion({ isOpen: true, nombre: '', corte: fechaCorte || '', guardando: false })} className="flex items-center gap-1.5 bg-pink-600 hover:bg-pink-700 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase shadow-sm transition-all"><Bookmark className="w-3.5 h-3.5" /> Guardar versión</button>
                                  <button onClick={abrirCorteAnterior} title="Calcular la versión de un corte que ya pasó con el Excel de padrón de ese corte" className="flex items-center gap-1.5 bg-white hover:bg-beige-100 text-oxford-700 border-2 border-beige-300 px-3 py-2 rounded-xl text-[10px] font-black uppercase shadow-sm transition-all"><History className="w-3.5 h-3.5" /> Agregar corte anterior</button>
                                  {historialVersiones && <button onClick={exportarAnalisisVersionesExcel} title="Historial por corte, evolución por casilla, comparativo y ficha completa de cada versión" className="flex items-center gap-1.5 bg-white hover:bg-beige-100 text-oxford-700 border-2 border-beige-300 px-3 py-2 rounded-xl text-[10px] font-black uppercase shadow-sm transition-all"><FileDown className="w-3.5 h-3.5" /> Excel de análisis</button>}
                              </div>
                          </div>

                          {versionesExtra.length === 0 ? (
                              <div className="bg-beige-50 border-2 border-dashed border-beige-300 rounded-2xl px-5 py-4 text-sm font-bold text-slate-600">
                                  Aún no hay versiones guardadas. Cuando termines el armado de un corte, presiona <span className="text-oxford-700">"Guardar versión"</span> (aquí o en la Mesa de Diseño). Si ya tienes el Excel de padrón de cortes anteriores, agrégalos con <span className="text-oxford-700">"Agregar corte anterior"</span>.
                              </div>
                          ) : (
                              <>
                                  {fechaCorte && !versionesExtra.some(v => (v.fechaCorte || '').trim() === fechaCorte.trim()) && (
                                      <div className="mb-4 bg-amber-50 border-2 border-amber-300 rounded-xl px-4 py-3 flex items-start gap-2">
                                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                          <p className="text-xs font-bold text-amber-800">El corte actual ({fechaCorte}) todavía no tiene una versión guardada. Cuando termines de ajustar el armado de este corte, guárdalo como versión.</p>
                                      </div>
                                  )}

                                  <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl mb-4 w-fit">
                                      {[['comparar', 'Comparar dos versiones'], ['historial', 'Historial completo'], ['ficha', 'Ficha de una versión']].map(([k, l]) => (
                                          <button key={k} onClick={() => setVistaVersiones(k)} className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all ${vistaVersiones === k ? 'bg-violet-600 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-white'}`}>{l}</button>
                                      ))}
                                  </div>

                                  {vistaVersiones === 'comparar' && (
                                      <>
                                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end mb-4">
                                              <div>
                                                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest ml-1">Versión base (antes)</label>
                                                  <select className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={compVersionA} onChange={e => setCompVersionA(e.target.value)}>
                                                      {versionesExtra.map(v => <option key={v.id} value={v.id}>{etiquetaVersion(v)}</option>)}
                                                  </select>
                                              </div>
                                              <ArrowRight className="w-5 h-5 text-beige-500 mb-2.5 mx-auto hidden sm:block" />
                                              <div>
                                                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest ml-1">Comparar contra (después)</label>
                                                  <select className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={compVersionB} onChange={e => setCompVersionB(e.target.value)}>
                                                      <option value="actual">{etiquetaVersion(fotoExtraActual)}</option>
                                                      {versionesExtra.map(v => <option key={v.id} value={v.id}>{etiquetaVersion(v)}</option>)}
                                                  </select>
                                              </div>
                                          </div>

                                          {!comparacionVersiones ? (
                                              <p className="text-xs font-bold text-slate-400 text-center py-3">Elige dos versiones distintas para compararlas.</p>
                                          ) : (
                                              <>
                                                  <div className="flex flex-wrap gap-2 mb-4">
                                                      {Object.entries(ESTADOS_CAMBIO).map(([k, x]) => (
                                                          <span key={k} className={`border-2 px-3 py-1 rounded-full text-[9px] font-black uppercase ${x.cls}`}>{comparacionVersiones.conteo[k] || 0} {x.label}</span>
                                                      ))}
                                                  </div>
                                                  {renderTablaIndicadores([comparacionVersiones.A, comparacionVersiones.B], 'dos')}

                                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                                      <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full">Análisis por extraordinaria</p>
                                                      <select className="bg-slate-50 border-2 border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 outline-none" value={filtroDetalleVersiones} onChange={e => setFiltroDetalleVersiones(e.target.value)}>
                                                          <option value="relevantes">Nuevas, eliminadas, cambios de armado y de casillas</option>
                                                          <option value="cambios">Todas las que cambiaron (incluye solo padrón)</option>
                                                          <option value="todas">Todas las extraordinarias</option>
                                                      </select>
                                                  </div>
                                                  {(() => {
                                                      const filas = comparacionVersiones.detalle.filter(d => filtroDetalleVersiones === 'todas' || (filtroDetalleVersiones === 'cambios' ? d.estado !== 'igual' : ESTADOS_RELEVANTES.includes(d.estado)));
                                                      if (filas.length === 0) return <p className="text-xs font-bold text-slate-400 text-center py-4 bg-slate-50 rounded-2xl">No hay extraordinarias con este tipo de cambio.</p>;
                                                      const flecha = (a, b) => <span className="whitespace-nowrap">{a}<span className="text-beige-500 mx-1">→</span><span className="text-slate-800">{b}</span></span>;
                                                      const dif = (a, b) => { const d = (b || 0) - (a || 0); return d ? <span className={`ml-1 text-[9px] font-black ${d > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{fmtDiferencia(d)}</span> : null; };
                                                      return (
                                                          <div className="overflow-x-auto rounded-2xl border-2 border-slate-200 max-h-[32rem] overflow-y-auto custom-scrollbar">
                                                              <table className="w-full text-xs">
                                                                  <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                                                                      <tr>
                                                                          {['Movimiento', 'Sección', 'Casilla', 'Casillas', 'Localidades', 'Manzanas', 'Padrón', 'Lista'].map(h => <th key={h} className={`px-3 py-2 font-black uppercase text-[10px] ${['Padrón', 'Lista'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>)}
                                                                      </tr>
                                                                  </thead>
                                                                  <tbody>
                                                                      {filas.map(d => {
                                                                          const a = d.antes, b = d.despues;
                                                                          return (
                                                                              <tr key={d.clave} className="border-t border-slate-100 align-top">
                                                                                  <td className="px-3 py-2"><span className={`border px-2 py-0.5 rounded-full text-[9px] font-black uppercase whitespace-nowrap ${ESTADOS_CAMBIO[d.estado].cls}`}>{ESTADOS_CAMBIO[d.estado].label}</span></td>
                                                                                  <td className="px-3 py-2 font-bold text-slate-700">{d.seccion}</td>
                                                                                  <td className="px-3 py-2 font-black text-slate-800">{d.tipo}</td>
                                                                                  <td className="px-3 py-2 font-bold text-slate-500">{flecha(textoCasillas(a), textoCasillas(b))}</td>
                                                                                  <td className="px-3 py-2 font-bold text-slate-500 min-w-[12rem]">
                                                                                      {flecha(a?.localidades ? a.localidades.length : '—', b?.localidades ? b.localidades.length : '—')}
                                                                                      <div className="text-[10px] text-slate-500 mt-0.5">{textoLocalidades(b || a)}</div>
                                                                                      {d.localidadesAgregadas.length > 0 && <div className="text-[10px] text-emerald-700">+ {d.localidadesAgregadas.map(l => `${l.c} ${l.n}`.trim()).join(', ')}</div>}
                                                                                      {d.localidadesQuitadas.length > 0 && <div className="text-[10px] text-red-700">− {d.localidadesQuitadas.map(l => `${l.c} ${l.n}`.trim()).join(', ')}</div>}
                                                                                  </td>
                                                                                  <td className="px-3 py-2 font-bold text-slate-500 min-w-[10rem]">
                                                                                      {flecha(a ? a.manzanas.length : '—', b ? b.manzanas.length : '—')}
                                                                                      {a && b && a.sede !== b.sede && <div className="text-[10px] text-amber-700">Sede: {a.sede} → {b.sede}</div>}
                                                                                      {d.manzanasAgregadas.length > 0 && <div className="text-[10px] text-emerald-700">+ {d.manzanasAgregadas.join(', ')}</div>}
                                                                                      {d.manzanasQuitadas.length > 0 && <div className="text-[10px] text-red-700">− {d.manzanasQuitadas.join(', ')}</div>}
                                                                                  </td>
                                                                                  <td className="px-3 py-2 text-right font-bold text-slate-500">{flecha(a ? fmtNum(a.padron) : '—', b ? fmtNum(b.padron) : '—')}{dif(a?.padron, b?.padron)}</td>
                                                                                  <td className="px-3 py-2 text-right font-bold text-slate-500">{flecha(a ? fmtNum(a.lista) : '—', b ? fmtNum(b.lista) : '—')}{dif(a?.lista, b?.lista)}</td>
                                                                              </tr>
                                                                          );
                                                                      })}
                                                                  </tbody>
                                                              </table>
                                                          </div>
                                                      );
                                                  })()}
                                              </>
                                          )}
                                      </>
                                  )}

                                  {vistaVersiones === 'historial' && historialVersiones && (
                                      <>
                                          {(() => {
                                              const fotos = historialVersiones.fotos;
                                              const etiquetas = fotos.map(f => f.id === 'actual' ? 'Actual' : (f.fechaCorte || f.nombre));
                                              const serie = (fn) => fotos.map(f => { const v = fn(f); return typeof v === 'number' && !isNaN(v) ? v : null; });
                                              return (
                                                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-3">
                                                      <MiniColumnas titulo="Padrón del distrito" valores={serie(f => f.padronDistrito?.padron)} etiquetas={etiquetas} />
                                                      <MiniColumnas titulo="Casillas del distrito" valores={serie(f => f.resumenDistrito?.totalPadron)} etiquetas={etiquetas} />
                                                      <MiniColumnas titulo="Casillas extraordinarias" valores={serie(f => sumaExtras(f, 'casillasPadron'))} etiquetas={etiquetas} />
                                                      <MiniColumnas titulo="Padrón atendido por extra." valores={serie(f => sumaExtras(f, 'padron'))} etiquetas={etiquetas} />
                                                  </div>
                                              );
                                          })()}
                                          <button onClick={() => setTablaHistorialAbierta(v => !v)} className="flex items-center gap-1.5 text-[10px] font-black uppercase text-oxford-600 hover:text-pink-700 mb-3">
                                              {tablaHistorialAbierta ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} {tablaHistorialAbierta ? 'Ocultar' : 'Ver'} todos los indicadores por corte
                                          </button>
                                          {tablaHistorialAbierta && renderTablaIndicadores(historialVersiones.fotos, 'historial')}
                                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                              <p className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full">Evolución por extraordinaria</span><span className="text-[11px] font-bold text-slate-500">Cada celda se compara con la columna anterior</span></p>
                                              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600 cursor-pointer">
                                                  <input type="checkbox" className="accent-pink-600" checked={soloCambiosHistorial} onChange={e => setSoloCambiosHistorial(e.target.checked)} /> Solo las que cambiaron de armado o de casillas
                                              </label>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5 mb-2">
                                              {Object.entries(ESTADOS_CAMBIO).filter(([k]) => k !== 'igual').map(([k, x]) => <span key={k} className={`border px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${x.cls}`}>{x.label}</span>)}
                                          </div>
                                          {(() => {
                                              const filas = historialVersiones.filas.filter(f => !soloCambiosHistorial || f.relevante);
                                              if (filas.length === 0) return <p className="text-xs font-bold text-slate-400 text-center py-4 bg-slate-50 rounded-2xl">Ninguna extraordinaria cambió de armado ni de número de casillas entre las versiones.</p>;
                                              return (
                                                  <div className="overflow-x-auto rounded-2xl border-2 border-slate-200 max-h-[32rem] overflow-y-auto custom-scrollbar">
                                                      <table className="w-full text-xs">
                                                          <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                                                              <tr>
                                                                  <th className="px-3 py-2 text-left font-black uppercase text-[10px]">Sección</th>
                                                                  <th className="px-3 py-2 text-left font-black uppercase text-[10px]">Casilla</th>
                                                                  {historialVersiones.fotos.map(f => <th key={f.id} className="px-2 py-2 text-center"><div className="font-black uppercase text-[10px] whitespace-nowrap">{f.id === 'actual' ? 'Actual' : f.nombre}</div><div className="text-[9px] font-bold text-slate-400 whitespace-nowrap">{f.fechaCorte || 'sin corte'}</div></th>)}
                                                              </tr>
                                                          </thead>
                                                          <tbody>
                                                              {filas.map(fila => (
                                                                  <tr key={fila.clave} className="border-t border-slate-100">
                                                                      <td className="px-3 py-1.5 font-bold text-slate-700">{fila.seccion}</td>
                                                                      <td className="px-3 py-1.5 font-black text-slate-800">{fila.tipo}</td>
                                                                      {fila.celdas.map((c, i) => (
                                                                          <td key={i} className="px-1.5 py-1 text-center">
                                                                              {c.e ? (
                                                                                  <div title={`${ESTADOS_CAMBIO[c.estado]?.label || ''}\nLocalidades: ${textoLocalidades(c.e)}\nManzanas: ${c.e.manzanas.join(', ')}`} className={`rounded-lg border px-2 py-1 ${ESTADOS_CAMBIO[i === 0 ? 'igual' : c.estado].cls}`}>
                                                                                      <div className="font-black text-[11px] text-slate-800 whitespace-nowrap">{textoCasillas(c.e)}</div>
                                                                                      <div className="text-[9px] font-bold whitespace-nowrap">P {fmtNum(c.e.padron)} · {c.e.manzanas.length} mz{c.e.localidades ? ` · ${c.e.localidades.length} loc` : ''}</div>
                                                                                  </div>
                                                                              ) : c.estado === 'eliminada' ? (
                                                                                  <div className={`rounded-lg border px-2 py-1 text-[9px] font-black uppercase ${ESTADOS_CAMBIO.eliminada.cls}`}>Eliminada</div>
                                                                              ) : <span className="text-slate-300">—</span>}
                                                                          </td>
                                                                      ))}
                                                                  </tr>
                                                              ))}
                                                          </tbody>
                                                      </table>
                                                  </div>
                                              );
                                          })()}
                                      </>
                                  )}

                                  {vistaVersiones === 'ficha' && (() => {
                                      const f = fotoPorId(fichaVersionId) || fotoExtraActual;
                                      const extras = f.extras || [];
                                      const locsAtendidas = extras.every(e => Array.isArray(e.localidades)) ? new Set(extras.flatMap(e => e.localidades.map(l => `${e.municipio}|${l.c}`))).size : null;
                                      return (
                                          <>
                                              <div className="flex flex-wrap items-end gap-3 mb-3">
                                                  <div className="min-w-[16rem]">
                                                      <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest ml-1">Versión</label>
                                                      <select className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={fichaVersionId} onChange={e => setFichaVersionId(e.target.value)}>
                                                          {versionesExtra.map(v => <option key={v.id} value={v.id}>{etiquetaVersion(v)}</option>)}
                                                          <option value="actual">{etiquetaVersion(fotoExtraActual)}</option>
                                                      </select>
                                                  </div>
                                                  <p className="text-[11px] font-bold text-slate-500 pb-2 flex-1">{origenVersion(f)}</p>
                                              </div>
                                              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mb-4">
                                                  {[['Padrón distrito', fmtNum(f.padronDistrito?.padron)], ['Casillas distrito (P)', fmtNum(f.resumenDistrito?.totalPadron)], ['Extraordinarias', extras.length], ['Casillas extra (P)', sumaExtras(f, 'casillasPadron')], ['Casillas extra (L)', sumaExtras(f, 'casillasLista')], ['Localidades', fmtNum(locsAtendidas)], ['Manzanas', new Set(extras.flatMap(e => e.manzanas || [])).size], ['Padrón atendido', fmtNum(sumaExtras(f, 'padron'))]].map(([l, v]) => (
                                                      <div key={l} className="bg-slate-50 border-2 border-slate-200 rounded-xl p-2.5 text-center">
                                                          <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">{l}</p>
                                                          <p className="text-sm font-black text-slate-800 mt-0.5">{v}</p>
                                                      </div>
                                                  ))}
                                              </div>
                                              <div className="overflow-x-auto rounded-2xl border-2 border-slate-200 max-h-[32rem] overflow-y-auto custom-scrollbar">
                                                  <table className="w-full text-xs">
                                                      <thead className="bg-oxford-500 text-white sticky top-0 z-10">
                                                          <tr>
                                                              {['Sección', 'Casilla', 'Casillas (Padrón)', 'Casillas (Lista)', 'Localidades', 'Manzanas', 'Padrón', 'Lista'].map(h => <th key={h} className={`px-3 py-2 font-black uppercase text-[10px] ${['Padrón', 'Lista'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>)}
                                                          </tr>
                                                      </thead>
                                                      <tbody>
                                                          {extras.length === 0 && <tr><td colSpan={8} className="px-3 py-4 text-center font-bold text-slate-400">Esta versión no tiene extraordinarias.</td></tr>}
                                                          {extras.map(e => (
                                                              <tr key={e.clave} className="border-t border-slate-100 align-top">
                                                                  <td className="px-3 py-2 font-bold text-slate-700">{e.seccion}{e.municipio && <div className="text-[9px] text-slate-400">{e.municipio}</div>}</td>
                                                                  <td className="px-3 py-2 font-black text-slate-800">{e.tipo}</td>
                                                                  <td className="px-3 py-2 font-bold text-slate-700">{e.casillasPadron} <span className="text-slate-400">· {e.nomenclaturaPadron || '—'}</span>{e.repartoPadron && <div className="text-[9px] text-slate-400">{e.repartoPadron.map(r => `${r.n}: ${r.v}`).join(' · ')}</div>}</td>
                                                                  <td className="px-3 py-2 font-bold text-slate-700">{e.casillasLista} <span className="text-slate-400">· {e.nomenclaturaLista || '—'}</span>{e.repartoLista && <div className="text-[9px] text-slate-400">{e.repartoLista.map(r => `${r.n}: ${r.v}`).join(' · ')}</div>}</td>
                                                                  <td className="px-3 py-2 font-bold text-slate-600 min-w-[10rem]">{e.localidades ? <>{e.localidades.length} <div className="text-[10px] text-slate-500">{textoLocalidades(e)}</div></> : '—'}</td>
                                                                  <td className="px-3 py-2 font-bold text-slate-600 min-w-[12rem]">{(e.manzanas || []).length} <span className="text-[9px] text-slate-400">· sede {e.sede}</span><div className="text-[10px] text-slate-500">{e.manzanasDetalle ? e.manzanasDetalle.map(m => `${m.k} (${m.p})`).join(', ') : (e.manzanas || []).join(', ')}</div></td>
                                                                  <td className="px-3 py-2 text-right font-black text-slate-800">{fmtNum(e.padron)}</td>
                                                                  <td className="px-3 py-2 text-right font-black text-slate-800">{fmtNum(e.lista)}</td>
                                                              </tr>
                                                          ))}
                                                      </tbody>
                                                  </table>
                                              </div>
                                          </>
                                      );
                                  })()}

                                  <div className="mt-4 pt-4 border-t border-slate-100">
                                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Versiones guardadas ({versionesExtra.length})</p>
                                      <div className="flex flex-wrap gap-2">
                                          {versionesExtra.map(v => (
                                              <div key={v.id} className="flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-beige-100 border border-beige-300 text-oxford-700" title={origenVersion(v)}>
                                                  <span className="text-[10px] font-black uppercase">{v.nombre}</span>
                                                  <span className="text-[9px] font-bold text-beige-600">{v.fechaCorte || 's/corte'} · {(v.extras || []).length} extra.{v.origen === 'archivo' ? ' · desde archivo' : ''}{!(v.extras || []).some(e => e.localidades) && (v.extras || []).length ? ' · datos básicos' : ''}</span>
                                                  <button onClick={() => eliminarVersionExtra(v)} title="Eliminar versión" className="p-1 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Trash2 className="w-3 h-3" /></button>
                                              </div>
                                          ))}
                                      </div>
                                  </div>
                              </>
                          )}
                      </div>
                  </div>
          </div>
          )}

          {proyeccionTab === 'folios' && (
          <div className="bg-white rounded-[2.5rem] shadow-sm border-2 border-slate-200 overflow-hidden">
                  <div className="px-4 sm:px-8 pt-8 pb-8 space-y-6">
                      <div className="flex flex-wrap justify-between items-start gap-4 text-left pt-2">
                          <div className="text-left">
                              <h2 className="text-3xl font-black tracking-tight uppercase text-slate-800 text-left">Asignación de Folios de Boletas</h2>
                              <p className="text-slate-500 font-bold text-xs uppercase tracking-[0.2em] text-left mt-1">Boletas de Diputación Federal · Lista Nominal</p>
                          </div>
                          <button onClick={exportarFoliosExcel} className="bg-pink-600 hover:bg-pink-700 text-white px-5 py-3 rounded-2xl font-black text-xs uppercase flex items-center gap-2 shadow-md active:scale-95 transition-all"><FileDown className="w-5 h-5" /> Exportar Excel</button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border-2 border-slate-200 rounded-2xl p-5">
                          <div>
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Cabecera Distrital</label>
                              <input type="text" placeholder="Ej. TEPEXPAN" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={cabeceraDistrital} onChange={e => { const val = e.target.value.toUpperCase(); setCabeceraDistrital(val); localStorage.setItem(`proyector_cabecera_D${distritoInfo.numero}`, val); }} />
                              <p className="text-[10px] text-slate-400 mt-1">Nombre de la cabecera del distrito (aparece en "Distrito: {distritoInfo.numero} ..." del Excel). Se guarda por distrito.</p>
                          </div>
                          <div>
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Boletas x Repres. RPP Nacional</label>
                              <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={folioConfig.boletasRppNacionales} onChange={e => setFolioConfig({...folioConfig, boletasRppNacionales: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                              <p className="text-[10px] text-slate-400 mt-1">Default: 2 x 8 partidos nacionales vigentes. Sin lineamiento exacto confirmado — ajustar si la Junta define otra cifra.</p>
                          </div>
                          <div>
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Boletas x Repres. RPP Local</label>
                              <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={folioConfig.boletasRppLocales} onChange={e => setFolioConfig({...folioConfig, boletasRppLocales: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                              <p className="text-[10px] text-slate-400 mt-1">Default: 1 x 2 partidos locales vigentes en Edomex (PRD, Podemos).</p>
                          </div>
                          <div>
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Boletas x Candidatura Indep.</label>
                              <input type="number" min="0" className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-slate-800" value={folioConfig.boletasCandidaturaIndependiente} onChange={e => setFolioConfig({...folioConfig, boletasCandidaturaIndependiente: e.target.value === '' ? '' : parseInt(e.target.value)})} />
                              <p className="text-[10px] text-slate-400 mt-1">Default: 0 (sin candidaturas independientes registradas en el corte actual).</p>
                          </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                          <div className="bg-oxford-500 p-4 rounded-xl text-center">
                              <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1">Secciones</p>
                              <p className="text-xl font-black text-white">{totalesFolios.totalSecciones}</p>
                          </div>
                          <div className="bg-oxford-500 p-4 rounded-xl text-center">
                              <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1">Casillas</p>
                              <p className="text-xl font-black text-white">{totalesFolios.totalCasillas}</p>
                          </div>
                          <div className="bg-oxford-500 p-4 rounded-xl text-center">
                              <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-1">Ciudadanos</p>
                              <p className="text-xl font-black text-white">{totalesFolios.totalCiudadanos.toLocaleString()}</p>
                          </div>
                          <div className="bg-oxford-500 p-4 rounded-xl text-center">
                              <p className="text-[10px] font-bold text-pink-400 uppercase tracking-widest mb-1">Total Boletas</p>
                              <p className="text-xl font-black text-pink-400">{totalesFolios.totalBoletas.toLocaleString()}</p>
                          </div>
                          <div className="bg-oxford-500 p-4 rounded-xl text-center col-span-2 sm:col-span-1">
                              <p className="text-[10px] font-bold text-pink-400 uppercase tracking-widest mb-1">Folio Final</p>
                              <p className="text-xl font-black text-pink-400">{totalesFolios.folioFinalDistrito.toLocaleString()}</p>
                          </div>
                      </div>

                      <div className="bg-white rounded-2xl border-2 border-slate-200 overflow-auto max-h-[500px]">
                          <table className="w-full text-left border-collapse min-w-[900px]">
                              <thead className="bg-oxford-500 text-white text-[11px] font-black uppercase tracking-widest border-b-8 border-pink-600">
                                  <tr>
                                      <th className="p-4">Municipio</th>
                                      <th className="p-4">Sección</th>
                                      <th className="p-4">Casilla</th>
                                      <th className="p-4 text-right">Ciudadanos</th>
                                      <th className="p-4 text-right">RPP Nac.</th>
                                      <th className="p-4 text-right">RPP Loc.</th>
                                      <th className="p-4 text-right">Cand. Ind.</th>
                                      <th className="p-4 text-right">Total Boletas</th>
                                      <th className="p-4 text-right">Folio Inicial</th>
                                      <th className="p-4 text-right">Folio Final</th>
                                  </tr>
                              </thead>
                              <tbody className="text-xs font-bold divide-y divide-slate-100">
                                  {filasFolios.map(f => (
                                      <tr key={f.id} className={`hover:bg-slate-50 ${f.categoria === 'ESPECIAL' ? 'bg-yellow-100' : ''}`}>
                                          <td className="p-4 text-slate-600">{f.municipio}</td>
                                          <td className="p-4 text-slate-900">{f4(f.seccion)}</td>
                                          <td className="p-4 text-slate-600">{f.nombreCasilla}</td>
                                          <td className="p-4 text-right text-slate-900">{f.ciudadanos.toLocaleString()}</td>
                                          <td className="p-4 text-right text-slate-500">{f.boletasRppNacionales}</td>
                                          <td className="p-4 text-right text-slate-500">{f.boletasRppLocales}</td>
                                          <td className="p-4 text-right text-slate-500">{f.boletasCandidaturaIndependiente}</td>
                                          <td className="p-4 text-right text-oxford-700 font-black">{f.totalBoletas.toLocaleString()}</td>
                                          <td className="p-4 text-right text-slate-500 font-mono">{String(f.folioInicial).padStart(7, '0')}</td>
                                          <td className="p-4 text-right text-slate-500 font-mono">{String(f.folioFinal).padStart(7, '0')}</td>
                                      </tr>
                                  ))}
                              </tbody>
                          </table>
                      </div>
                  </div>
          </div>
          )}

          {proyeccionTab === 'listado' && (
          <div className="bg-white rounded-[2.5rem] shadow-sm border-2 border-slate-200 overflow-hidden">
                  <div className="px-4 sm:px-8 pt-8 pb-8 space-y-6">
                      <div className="flex flex-col gap-5 text-left">
                         {/* FILA 1 — título + las dos acciones que importan, mismo tamaño, mismo corte */}
                         <div className="flex flex-wrap items-center justify-between gap-4 text-left">
                             <div className="text-left">
                                 <h2 className="text-3xl font-black tracking-tight uppercase text-slate-800 text-left">PROYECCIÓN DE CASILLAS</h2>
                                 <p className="text-slate-500 font-bold text-xs uppercase tracking-[0.2em] text-left mt-1">Listado consolidado por sección con proyección individual</p>
                             </div>
                             <div className="flex flex-wrap items-start gap-2.5">
                                 <button onClick={abrirCasillasEspeciales} className="bg-oxford-500 hover:bg-oxford-600 text-white px-5 py-3 rounded-2xl shadow-lg active:scale-95 transition-all flex items-center gap-3 text-left relative z-40">
                                     <Star className="w-6 h-6 text-beige-300 shrink-0" />
                                     <span className="text-sm font-black uppercase">Casillas Especiales{especialesOrdenadas.length > 0 ? ` (${especialesOrdenadas.length})` : ''}</span>
                                 </button>
                                 <div className="flex flex-col gap-2 relative z-40">
                                     <button onClick={exportarProyeccionOficial} className="bg-pink-600 hover:bg-pink-700 text-white px-5 py-3 rounded-2xl shadow-lg active:scale-95 transition-all flex items-center gap-3 text-left">
                                         <Download className="w-6 h-6 text-pink-200 shrink-0" />
                                         <span className="text-left leading-tight">
                                             <span className="block text-sm font-black uppercase">Proyección Oficial INE</span>
                                             <span className="block text-[9px] font-bold uppercase text-pink-200 tracking-wide">{(oficialMenores100 || oficialProporcional) ? 'Versión ajustada' : 'Envío oficial a Junta Local'}</span>
                                         </span>
                                     </button>
                                     {[
                                         { valor: oficialMenores100, set: setOficialMenores100, texto: 'Incluir menores de 100', ayuda: 'Las básicas de menos de 100 electores que no se instalan salen como una casilla normal.' },
                                         { valor: oficialProporcional, set: setOficialProporcional, texto: 'Distribución proporcional de padrón y lista', ayuda: 'Si padrón y lista dan distinto número de casillas, ambos se distribuyen proporcionalmente en el número mayor (p. ej., padrón 3 y lista 2: la lista se distribuye en las 3 casillas).' },
                                     ].map(op => (
                                         <div key={op.texto} className="flex items-center gap-2 px-1 w-0 min-w-full">
                                             <button type="button" role="switch" aria-checked={op.valor} onClick={() => op.set(v => !v)} className="flex items-center gap-2 group text-left">
                                                 <span className={`relative inline-flex shrink-0 w-8 h-[18px] rounded-full transition-colors ${op.valor ? 'bg-pink-600' : 'bg-slate-300 group-hover:bg-slate-400'}`}>
                                                     <span className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-transform ${op.valor ? 'translate-x-[14px]' : ''}`} />
                                                 </span>
                                                 <span className={`text-[11px] leading-snug font-bold ${op.valor ? 'text-slate-800' : 'text-slate-500 group-hover:text-slate-700'}`}>{op.texto}</span>
                                             </button>
                                             <span className="relative group/info">
                                                 <Info className="w-3.5 h-3.5 text-slate-400 cursor-help" />
                                                 <span className="pointer-events-none absolute right-0 top-5 w-72 rounded-xl bg-slate-800 text-white text-[11px] font-medium leading-snug px-3.5 py-2.5 shadow-xl opacity-0 group-hover/info:opacity-100 transition-opacity z-50">
                                                     Solo cambia esta descarga: {op.ayuda}
                                                 </span>
                                             </span>
                                         </div>
                                     ))}
                                 </div>
                             </div>
                         </div>

                         {/* FILA 2 — barra de herramientas: buscar/filtrar a la izquierda, exports secundarios a la derecha */}
                         <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border-2 border-slate-100 rounded-2xl px-4 py-3 text-left">
                             <div className="flex flex-wrap items-center gap-2">
                                 <div className="relative">
                                     <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                     <input type="text" placeholder="Buscar sección, nomenclatura o tipo..." className="pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-56 focus:ring-2 focus:ring-pink-500 text-slate-800" value={busquedaProyeccion} onChange={e => setBusquedaProyeccion(e.target.value)} />
                                 </div>
                                 <div className="flex items-center gap-1.5 bg-white border-2 border-slate-300 rounded-full pl-3 pr-1.5 py-1 focus-within:ring-2 focus-within:ring-pink-500">
                                     <span className="text-[9px] font-black uppercase text-slate-400 tracking-wide">Corte</span>
                                     <input type="text" value={fechaCorte} onChange={e => setFechaCorte(e.target.value)} placeholder="DD/MM/AAAA" className="w-24 py-1 text-xs font-black text-slate-800 outline-none text-center bg-transparent" />
                                 </div>
                                 <span className="w-px h-6 bg-slate-200 mx-0.5"></span>
                                 <button onClick={() => setFiltroAlerta(filtroAlerta === 'variacion' ? null : 'variacion')} className={`px-3.5 py-2 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 border-2 transition-all ${filtroAlerta === 'variacion' ? 'bg-orange-600 border-orange-600 text-white shadow-md' : 'bg-white border-orange-200 text-orange-700 hover:bg-orange-50'}`}>
                                     <AlertTriangle className="w-3.5 h-3.5" /> Variación ({countVariacion})
                                 </button>
                                 <button onClick={() => setFiltroAlerta(filtroAlerta === 'menos100' ? null : 'menos100')} className={`px-3.5 py-2 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 border-2 transition-all ${filtroAlerta === 'menos100' ? 'bg-amber-600 border-amber-600 text-white shadow-md' : 'bg-white border-amber-200 text-amber-700 hover:bg-amber-50'}`}>
                                     <AlertTriangle className="w-3.5 h-3.5" /> Menos de 100 ({countMenos100})
                                 </button>
                                 <button onClick={() => setFiltroAlerta(filtroAlerta === 'cerca750' ? null : 'cerca750')} title={`Padrón o lista a ${MARGEN_CORTE_750} electores o menos de cambiar el número de casillas (750 es 1 casilla; la segunda se abre en 751, la tercera en 1,501…)`} className={`px-3.5 py-2 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 border-2 transition-all ${filtroAlerta === 'cerca750' ? 'bg-oxford-500 border-violet-600 text-white shadow-md' : 'bg-white border-violet-200 text-violet-700 hover:bg-violet-50'}`}>
                                     <AlertTriangle className="w-3.5 h-3.5" /> Cerca del Corte de 750 ({countCercaCorte750})
                                 </button>
                                 {filtroAlerta && (
                                     <button onClick={() => setFiltroAlerta(null)} className="px-3.5 py-2 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 border-2 border-slate-200 text-slate-500 hover:bg-slate-100 transition-all bg-white">
                                         <X className="w-3.5 h-3.5" /> Quitar filtro
                                     </button>
                                 )}
                             </div>
                             <div className="flex items-center gap-2 pr-1">
                                 <button onClick={exportarReporteObservaciones} className="bg-oxford-500 hover:bg-oxford-600 text-white px-4 py-2 rounded-xl font-black text-[10px] uppercase flex items-center gap-1.5 shadow-sm transition-all active:scale-95 relative z-40"><AlertTriangle className="w-3.5 h-3.5" /> Observaciones</button>
                                 <button onClick={exportarQGIS} disabled={!hayManzanas} title={!hayManzanas ? 'No aplica: el padrón de este distrito no trae manzanas' : ''} className={`px-4 py-2 rounded-xl font-black text-[10px] uppercase flex items-center gap-1.5 shadow-sm transition-all relative z-40 ${!hayManzanas ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-slate-700 hover:bg-oxford-600 text-white active:scale-95'}`}><MapIcon className="w-3.5 h-3.5" /> QGIS</button>
                             </div>
                         </div>
                      </div>

                      {seccionesSinBasica.length > 0 && (
                          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-5 py-3 mb-3 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <p className="text-xs font-bold text-amber-800">Sección(es) sin básica: {seccionesSinBasica.map(f4).join(', ')}. Todos sus electores están en extraordinarias, y primero es la básica: deja en la básica al menos una manzana con electores (quítala de la extraordinaria en Polígonos guardados).</p>
                          </div>
                      )}
                      {remanentesBasica.invalidas.length > 0 && (
                          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-5 py-4 space-y-2">
                              <p className="text-xs font-black uppercase text-amber-800 flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {remanentesBasica.invalidas.length === 1 ? 'Hay 1 asignación en pausa' : `Hay ${remanentesBasica.invalidas.length} asignaciones en pausa`} (no se está aplicando)</p>
                              {remanentesBasica.invalidas.map(inv => (
                                  <div key={inv.origen} className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-800">
                                      <span><span className="font-black">Sección {f4(inv.origen)} → {f4(inv.destino)}:</span> {inv.motivo.charAt(0).toUpperCase() + inv.motivo.slice(1)}. Mientras esté en pausa, sus electores se quedan en su propia sección; si ya no la necesitas, quítala.</span>
                                      <button onClick={() => quitarAsignacionSeccion(inv.origen, inv.destino)} className="text-[10px] font-black uppercase text-red-600 hover:text-red-700">Quitar asignación</button>
                                  </div>
                              ))}
                          </div>
                      )}
                      {seccionesMostradas.length === 0 ? (
                          <div className="p-16 text-center text-slate-400 font-bold">No se encontraron secciones o casillas que coincidan con los filtros aplicados.</div>
                      ) : (
                          <div className="bg-white rounded-[2.5rem] shadow-xl border-2 border-slate-200 overflow-hidden overflow-x-auto text-left">
                              <table className="w-full text-left border-collapse min-w-[1000px] text-left">
                                  <thead className="bg-oxford-500 text-white text-[10px] font-black uppercase tracking-widest border-b-4 border-pink-600 text-left">
                                      <tr>
                                          <th className="p-3 text-left">Sección</th>
                                          <th className="p-3 text-left">Grupo</th>
                                          <th className="p-3 text-left">Nomenclatura</th>
                                          <th className="p-3 text-left">Padrón / Lista</th>
                                          <th className="p-3 text-left">Proyección Detallada</th>
                                          <th className="p-3 text-center text-left">Total Casillas</th>
                                      </tr>
                                  </thead>
                                  <tbody className="text-xs font-bold divide-y divide-slate-100 text-left">
                                      {seccionesMostradas.map((grupo) => {
                                          const isExpanded = !!seccionesExpandidas[grupo.seccion] || busquedaProyeccion.trim() !== '' || !!filtroAlerta;
                                          return (
                                              <React.Fragment key={grupo.seccion}>
                                                  <tr onClick={() => toggleSeccion(grupo.seccion)} className={`cursor-pointer transition-colors ${isExpanded ? 'bg-beige-100' : 'hover:bg-slate-50'} ${grupo.tieneVariacion ? 'bg-red-50/50' : ''}`}>
                                                      <td className="p-2.5" colSpan={4}>
                                                          <div className="flex items-center gap-3 flex-wrap">
                                                              {isExpanded ? <ChevronUp className="w-4 h-4 text-pink-600 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />}
                                                              <span className="font-black text-slate-900 text-sm">Sec {f4(grupo.seccion)}</span>
                                                              <div className="flex flex-wrap gap-1">
                                                                  {grupo.categorias.map(cat => (
                                                                      <span key={cat} className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-widest ${cat === 'EXTRAORDINARIA' ? 'bg-beige-200 text-oxford-700' : cat === 'ESPECIAL' ? 'bg-slate-200 text-slate-800' : 'bg-slate-100 text-slate-600'}`}>{cat}</span>
                                                                  ))}
                                                                  {seccionesSinBasica.some(sb => String(sb) === String(grupo.seccion)) && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Sin básica</span>}
                                                                  {grupo.rows.some(r => r.asignadaA) && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-slate-100 border border-slate-300 text-slate-700">Asignada a sec {f4(grupo.rows.find(r => r.asignadaA).asignadaA)}</span>}
                                                                  {grupo.rows.some(r => r.recibeDe && r.recibeDe.length) && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-slate-100 border border-slate-300 text-slate-700">Recibe sec {grupo.rows.find(r => r.recibeDe && r.recibeDe.length).recibeDe.map(f4).join(', ')}</span>}
                                                                  {grupo.tieneNoInstala && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> No Instala</span>}
                                                                  {grupo.tieneVariacion && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-red-100 text-red-700 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Variación</span>}
                                                                  {grupo.tieneCercaCorte750 && <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-violet-100 text-violet-700 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Cerca del Corte de 750 · {textoMargenCorte750(grupo.margenMinCorte750)}</span>}
                                                              </div>
                                                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-auto mr-4">{grupo.rows.length} {grupo.rows.length === 1 ? 'registro' : 'registros'}</span>
                                                          </div>
                                                      </td>
                                                      <td className="p-2.5"></td>
                                                      <td className="p-2.5 text-center">
                                                          <div className="flex flex-col items-center justify-center">
                                                              <span className="text-base font-black text-oxford-700">P: {grupo.totalPadron}</span>
                                                              <span className="text-xs font-bold text-slate-600 mt-0.5">L: {grupo.totalLista}</span>
                                                          </div>
                                                      </td>
                                                  </tr>
                                                  {isExpanded && grupo.rows.map((row, idx) => {
                                                      const noInstala = row.distPadron.some(d => d.nombre === 'NO INSTALA') || row.distLista.some(d => d.nombre === 'NO INSTALA');
                                                      return (
                                                          <tr key={idx} className={`hover:bg-slate-50 transition-colors ${row.categoria === 'EXTRAORDINARIA' ? 'bg-beige-100/40' : row.categoria === 'ESPECIAL' ? 'bg-slate-50' : ''}`}>
                                                              <td className="p-2.5"></td>
                                                              <td className="p-2.5"><span className={`text-[9px] font-black tracking-widest uppercase ${row.categoria === 'EXTRAORDINARIA' ? 'text-pink-600' : row.categoria === 'ESPECIAL' ? 'text-slate-800' : 'text-slate-500'}`}>{String(row.categoria)}</span></td>
                                                              <td className="p-2.5">
                                                                  <div className="flex flex-col gap-1">
                                                                      {row.nomenclaturaPadron && <span className={`px-2 py-0.5 rounded-md text-[9px] font-black shadow-sm border ${row.categoria === 'EXTRAORDINARIA' ? 'bg-pink-600 text-white border-pink-700' : row.categoria === 'ESPECIAL' ? 'bg-oxford-500 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-300'}`}>P: {String(row.nomenclaturaPadron)}</span>}
                                                                      {row.nomenclaturaLista && <span className={`px-2 py-0.5 rounded-md text-[9px] font-black shadow-sm border ${row.categoria === 'EXTRAORDINARIA' ? 'bg-slate-100 text-slate-700 border-slate-300' : row.categoria === 'ESPECIAL' ? 'bg-slate-200 text-slate-800 border-slate-400' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>L: {String(row.nomenclaturaLista)}</span>}
                                                                  </div>
                                                              </td>
                                                              <td className="p-2.5 text-slate-500 font-mono text-left">
                                                                  <div className="flex flex-col gap-0.5">
                                                                      <span className="text-slate-900 font-black text-sm">P: {Number(row.padronRef).toLocaleString()}</span>
                                                                      <span className="text-slate-500 text-[11px] font-bold">L: {Number(row.listaRef).toLocaleString()}</span>
                                                                      {row.asignadaA && (
                                                                          <span className="mt-0.5 inline-flex flex-wrap items-center gap-1.5 w-fit">
                                                                              <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-slate-100 border border-slate-300 text-slate-700 font-sans">Padrón asignado a la sección {f4(row.asignadaA)}</span>
                                                                              <button onClick={(e) => { e.stopPropagation(); quitarAsignacionSeccion(row.seccion, row.asignadaA); }} className="text-[9px] font-black uppercase text-red-600 hover:text-red-700 font-sans">Quitar asignación</button>
                                                                          </span>
                                                                      )}
                                                                      {!row.asignadaA && row.categoria === 'BASICA' && noInstala && !(row.recibeDe && row.recibeDe.length) && (
                                                                          <button onClick={(e) => { e.stopPropagation(); abrirAsignarSeccion(row.seccion); }} title="Los electores de esta sección irán a votar a otra sección; su padrón y lista se suman allá" className="mt-0.5 w-fit px-2 py-0.5 rounded-md bg-pink-600 hover:bg-pink-700 text-white text-[9px] font-black uppercase font-sans">Asignar a otra sección</button>
                                                                      )}
                                                                      {row.categoria === 'BASICA' && row.recibeDe && row.recibeDe.length > 0 && (
                                                                          <span className="mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-slate-100 border border-slate-300 text-slate-700 w-fit font-sans">Incluye padrón y lista de la sección {row.recibeDe.map(f4).join(', ')} asignada por menos de 100 (+{Number(row.padronRecibido).toLocaleString()} / +{Number(row.listaRecibida).toLocaleString()})</span>
                                                                      )}
                                                                      {row.categoria === 'BASICA' && row.recibeDe && row.recibeDe.length > 0 && noInstala && (
                                                                          <span className="mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-50 border border-amber-300 text-amber-800 w-fit font-sans">Aun con lo asignado no llega a 100: no se proyecta</span>
                                                                      )}
                                                                      {row.categoria !== 'ESPECIAL' && (estaCercaDelCorte750(row.padronRef) || estaCercaDelCorte750(row.listaRef)) && (() => {
                                                                          const margen = margenMinCorte750(row.padronRef, row.listaRef);
                                                                          const nivel = nivelRiesgoCorte750(margen.electores);
                                                                          const colorNivel = nivel === 'ALTO' ? 'bg-red-100 text-red-700' : nivel === 'MEDIO' ? 'bg-orange-100 text-orange-700' : 'bg-violet-100 text-violet-700';
                                                                          return (
                                                                              <span className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase w-fit ${colorNivel}`}><AlertTriangle className="w-3 h-3" /> {textoMargenCorte750(margen)} · {nivel}</span>
                                                                          );
                                                                      })()}
                                                                  </div>
                                                              </td>
                                                              <td className="p-2.5 text-left">
                                                                  <div className="flex flex-col gap-1">
                                                                      <div className="flex flex-wrap gap-1 text-left">
                                                                          {row.distPadron.map((item, i) => {
                                                                              const isNoInstala = item.nombre === 'NO INSTALA';
                                                                              return (
                                                                                  <span key={`p-${i}`} className={`border px-1.5 py-0.5 rounded text-[9px] text-left flex items-center gap-1 shadow-sm ${isNoInstala ? 'bg-amber-100 border-amber-300 text-amber-800 font-black' : row.categoria === 'ESPECIAL' ? 'bg-slate-100 border-slate-300 text-slate-700 font-bold' : 'bg-beige-100 border-beige-400 text-oxford-700 font-bold'}`}>
                                                                                      <span className="font-black text-[9px] opacity-50">P:</span>
                                                                                      <span>{item.nombre} {!isNoInstala && `(${item.valor})`}</span>
                                                                                      {isNoInstala && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                                                                  </span>
                                                                              );
                                                                          })}
                                                                      </div>
                                                                      <div className="flex flex-wrap gap-1 text-left">
                                                                          {row.distLista.map((item, i) => {
                                                                              const isNoInstala = item.nombre === 'NO INSTALA';
                                                                              return (
                                                                                  <span key={`l-${i}`} className={`border px-1.5 py-0.5 rounded text-[9px] text-left flex items-center gap-1 shadow-sm ${isNoInstala ? 'bg-amber-100 border-amber-300 text-amber-800 font-black' : row.categoria === 'ESPECIAL' ? 'bg-slate-200 border-slate-400 text-slate-800 font-bold' : 'bg-slate-100 border-slate-300 text-slate-700 font-bold'}`}>
                                                                                      <span className="font-black text-[9px] opacity-50">L:</span>
                                                                                      <span>{item.nombre} {!isNoInstala && `(${item.valor})`}</span>
                                                                                      {isNoInstala && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                                                                  </span>
                                                                              );
                                                                          })}
                                                                      </div>
                                                                  </div>
                                                              </td>
                                                              <td className="p-2.5 text-center">
                                                                  <div className={`flex flex-col items-center justify-center p-2 rounded-xl border-2 ${row.variacion ? 'bg-red-50 border-red-200' : noInstala ? 'bg-amber-50 border-amber-300 shadow-sm' : 'bg-white border-slate-200 shadow-sm'}`}>
                                                                      <span className={`text-sm font-black ${noInstala ? 'text-amber-800' : 'text-oxford-700'}`}>P: {Number(row.countPadron)}</span>
                                                                      <span className={`text-xs font-bold mt-0.5 ${noInstala ? 'text-amber-600' : 'text-slate-600'}`}>L: {Number(row.countLista)}</span>
                                                                      {row.variacion && <AlertTriangle className="w-4 h-4 text-red-500 mt-1" title="Variación detectada entre Padrón y Lista" />}
                                                                      {!row.variacion && noInstala && (
                                                                          <div className="mt-1 flex items-center gap-1 px-2 py-1 rounded shadow-sm bg-amber-100 border border-amber-400 text-amber-900">
                                                                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                                                                              <span className="text-[9px] font-black uppercase leading-none text-center">No Instala</span>
                                                                          </div>
                                                                      )}
                                                                  </div>
                                                              </td>
                                                          </tr>
                                                      );
                                                  })}
                                              </React.Fragment>
                                          );
                                      })}
                                  </tbody>
                              </table>
                          </div>
                      )}
                  </div>
          </div>
          )}

          {proyeccionTab === 'ubicacion' && (
          <div className="bg-white rounded-[2.5rem] shadow-sm border-2 border-slate-200 overflow-hidden">
                  <div className="px-4 sm:px-8 pt-8 pb-8 space-y-6">

                      <div className="relative overflow-hidden p-8 rounded-[2.5rem] bg-oxford-600 text-white shadow-xl">
                          <div className="flex flex-wrap items-center justify-between gap-4">
                              <div className="flex items-center gap-6">
                                  <div className="bg-white/20 p-4 rounded-2xl shadow-inner ring-1 ring-beige-300/30"><Building2 className="w-8 h-8" /></div>
                                  <div>
                                      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-beige-200">Domicilios y sitios de instalación</p>
                                      <h2 className="text-2xl font-black">Módulo de Tipos de Domicilios de Casillas</h2>
                                  </div>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                  <label className="flex items-center gap-2 bg-white text-oxford-700 hover:bg-beige-100 px-4 py-2.5 rounded-xl text-xs font-black uppercase cursor-pointer transition-all shadow-md" title="Listado de Ubicación de Casillas 2023-2024: queda guardado como base para el Comparativo vs 2023-2024 y el reporte de secciones que aumentan, y asigna sus domicilios (te pregunta antes de cambiar uno que ya tengas)"><History className="w-4 h-4" /> {base2024 ? 'Actualizar base 2024' : 'Cargar base 2024'}<input type="file" className="hidden" accept=".xlsx,.xls,.csv" onChange={handleCargarBase2024} /></label>
                                  <label className="flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase cursor-pointer transition-all border border-white/30" title="Listado oficial del SUC (INE) de este proceso: asigna/actualiza TODOS los domicilios que coincidan y recalcula la Diferencia de Proyección. No cambia la Base 2024."><BarChart3 className="w-4 h-4" /> Importar Listado SUC<input type="file" className="hidden" accept=".xlsx,.xls,.csv" onChange={handleImportarListadoSUC} /></label>
                                  <label className="flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase cursor-pointer transition-all border border-white/30" title="Uso diario con tu propia plantilla: actualiza domicilios (nuevos o ya asignados). No toca la Diferencia de Proyección ni el Comparativo 2023-2024"><FileUp className="w-4 h-4" /> Importar Listado<input type="file" className="hidden" accept=".xlsx,.xls,.csv" onChange={handleImportarDomicilios} /></label>
                                  <button onClick={exportarPlantillaUbicacion} className="flex items-center gap-2 bg-white text-oxford-700 hover:bg-beige-100 px-4 py-2.5 rounded-xl text-xs font-black uppercase transition-all shadow-md"><FileDown className="w-4 h-4" /> Listado Tipos de Domicilio</button>
                                  <button onClick={() => setLimpiezaDomiciliosBloqueada(v => !v)} title={limpiezaDomiciliosBloqueada ? 'Toca para desbloquear la limpieza total (solo pruebas)' : 'Toca para bloquear de nuevo'} className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase transition-all shadow-md border ${limpiezaDomiciliosBloqueada ? 'bg-white/15 hover:bg-white/25 text-white border-white/30' : 'bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-300'}`}>
                                      {limpiezaDomiciliosBloqueada ? <><Lock className="w-4 h-4" /> Limpieza Total</> : <><Unlock className="w-4 h-4" /> Limpieza Desbloqueada</>}
                                  </button>
                                  {!limpiezaDomiciliosBloqueada && (
                                      <button onClick={limpiarTodosLosDomicilios} className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase transition-all shadow-md"><Trash2 className="w-4 h-4" /> Borrar Todos los Domicilios</button>
                                  )}
                              </div>
                          </div>
                          <div className="mt-4 bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-xs font-bold text-white">
                              {base2024
                                  ? <>Base 2024 guardada: “{base2024.archivo}” · {Number(base2024.totalCasillas).toLocaleString('es-MX')} casillas de {Number(base2024.totalSecciones).toLocaleString('es-MX')} secciones · cargada el {new Date(base2024.cargadoEn).toLocaleDateString('es-MX')}. Solo cambia si la actualizas.</>
                                  : <>Todavía no hay Base 2024 guardada. Cárgala una vez con tu Listado de Ubicación de Casillas 2023-2024: queda guardada para todo el equipo.</>}
                          </div>
                          <p className="text-xs text-pink-100 mt-4 font-bold max-w-3xl">"Cargar base 2024" guarda el Listado de Ubicación de Casillas 2023-2024 como base fija del Comparativo vs 2023-2024 y del reporte de secciones que aumentan, y asigna sus domicilios (si una casilla ya tiene otro, te pregunta). "Importar Listado SUC" es para el listado oficial de este proceso: asigna todos los domicilios que coincidan y recalcula la Diferencia de Proyección, sin tocar la Base 2024. "Importar Listado" es para tu propia plantilla del día a día: exporta "Listado Tipos de Domicilio", complétala y vuelve a subirla — actualiza domicilios nuevos o ya asignados (por ejemplo, si una casilla cambió de sede), sin tocar los demás reportes. Cada carga te avisa cuántos domicilios cambiaron, y el detalle queda en la pestaña "Última Actualización".</p>
                      </div>

                      <div className="flex gap-2">
                          <button onClick={() => setUbicacionVistaTab('listado')} className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase transition-all ${ubicacionVistaTab === 'listado' ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Listado de Domicilios</button>
                          <button onClick={() => setUbicacionVistaTab('historial')} className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-2 ${ubicacionVistaTab === 'historial' ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Última Actualización{historialCambiosDomicilio.length > 0 && <span className={`px-2 py-0.5 rounded-full text-[9px] ${ubicacionVistaTab === 'historial' ? 'bg-white/25' : 'bg-slate-300'}`}>{historialCambiosDomicilio.length}</span>}</button>
                      </div>

                      {ubicacionVistaTab === 'historial' ? (
                          <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-200 overflow-hidden">
                              {historialCambiosDomicilio.length === 0 ? (
                                  <p className="text-sm font-bold text-slate-400 text-center py-12">Todavía no hay cambios de domicilio registrados en este distrito.</p>
                              ) : (
                                  <>
                                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-6 pt-5">Esta misma bitácora se incluye como hoja adicional (con filtros) al exportar "Listado Tipos de Domicilio"</p>
                                  <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse min-w-[760px]">
                                          <thead className="bg-oxford-500 text-white text-[9px] font-black uppercase">
                                              <tr>
                                                  <th className="p-3">Sección</th>
                                                  <th className="p-3">Casilla</th>
                                                  <th className="p-3">Fecha y hora</th>
                                                  <th className="p-3">Origen</th>
                                                  <th className="p-3">Domicilio anterior</th>
                                                  <th className="p-3">Domicilio nuevo</th>
                                              </tr>
                                          </thead>
                                          <tbody className="text-xs font-bold divide-y divide-slate-100">
                                              {historialCambiosDomicilio.map(c => {
                                                  const origenLabel = { manual: 'Manual', completar: 'Completar', excel: 'Excel', suc: 'SUC', base2024: 'Base 2024' }[c.origen] || c.origen;
                                                  const origenColor = { manual: 'bg-slate-100 text-slate-700', completar: 'bg-violet-100 text-violet-700', excel: 'bg-amber-100 text-amber-700', suc: 'bg-sky-100 text-sky-700' }[c.origen] || 'bg-slate-100 text-slate-700';
                                                  const textoDom = (d) => d ? (d.domicilio || d.ubicacion || '(sin domicilio)') : '— (sin domicilio)';
                                                  return (
                                                      <tr key={c.id}>
                                                          <td className="p-3 text-slate-800">{c.seccion}</td>
                                                          <td className="p-3 text-slate-800">{c.casilla}</td>
                                                          <td className="p-3 text-slate-500">{new Date(c.fecha).toLocaleString('es-MX')}</td>
                                                          <td className="p-3"><span className={`px-2 py-1 rounded-full text-[9px] uppercase ${origenColor}`}>{origenLabel}</span></td>
                                                          <td className="p-3 text-slate-500 max-w-[220px] truncate" title={textoDom(c.antes)}>{textoDom(c.antes)}</td>
                                                          <td className="p-3 text-slate-800 max-w-[220px] truncate" title={textoDom(c.despues)}>{textoDom(c.despues)}</td>
                                                      </tr>
                                                  );
                                              })}
                                          </tbody>
                                      </table>
                                  </div>
                                  </>
                              )}
                          </div>
                      ) : (
                      <>
                      {Object.keys(conteoTiposDomicilio).length > 0 && (
                          <div className="bg-white rounded-3xl shadow-sm border-2 border-slate-200 px-6 py-5">
                              <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-3">Tipos de domicilio registrados</p>
                              <div className="flex flex-wrap gap-2">
                                  {(() => {
                                      const totalTipos = Object.values(conteoTiposDomicilio).reduce((s, n) => s + n, 0);
                                      return Object.entries(conteoTiposDomicilio).sort((a, b) => b[1] - a[1]).map(([tipo, count]) => (
                                          <button key={tipo} onClick={() => setFiltroTipoUbicacion(prev => prev === tipo ? 'todos' : tipo)} className={`px-4 py-2 rounded-full text-[10px] font-black uppercase transition-all ${filtroTipoUbicacion === tipo ? 'bg-pink-600 text-white shadow-md ring-2 ring-pink-300' : 'bg-beige-100 text-oxford-700 hover:bg-beige-200'}`}>{count} {tipo} ({totalTipos > 0 ? (count / totalTipos * 100).toFixed(1) : '0.0'}%) · {seccionesPorTipoDomicilio[tipo] || 0} {(seccionesPorTipoDomicilio[tipo] || 0) === 1 ? 'sección' : 'secciones'}</button>
                                      ));
                                  })()}
                              </div>
                          </div>
                      )}

                      {reporteDiferenciaProyeccion && (
                          <div className="rounded-2xl border-2 border-violet-300 bg-violet-50 overflow-hidden">
                              <button onClick={() => setDiferenciaProyeccionExpandido(v => !v)} className="w-full flex items-center justify-between gap-4 px-6 py-4 hover:bg-violet-100/50 transition-colors">
                                  <div className="flex items-center gap-3">
                                      {diferenciaProyeccionExpandido ? <ChevronUp className="w-5 h-5 text-violet-600 flex-shrink-0" /> : <ChevronDown className="w-5 h-5 text-violet-400 flex-shrink-0" />}
                                      <BarChart3 className="w-5 h-5 text-violet-600 flex-shrink-0" />
                                      <span className="text-sm font-black uppercase tracking-wide text-violet-700">Diferencia de Proyección (última importación)</span>
                                  </div>
                                  <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border-2 ${reporteDiferenciaProyeccion.seccionesConDiferencia === 0 ? 'bg-emerald-100 border-emerald-300 text-emerald-700' : 'bg-red-100 border-red-300 text-red-700'}`}>
                                      {reporteDiferenciaProyeccion.seccionesConDiferencia === 0 ? 'Sin diferencias' : `${reporteDiferenciaProyeccion.seccionesConDiferencia} sección(es) con diferencia`}
                                  </span>
                              </button>
                              {diferenciaProyeccionExpandido && (
                                  <div className="px-6 pb-6">
                                      <p className="text-xs font-bold text-violet-500 mb-3">Compara CANTIDADES: cuántas casillas trae el archivo importado vs. cuántas calcula tu proyección actual (Padrón/Lista), sección por sección. Es un chequeo dentro de este mismo proceso, no contra 2023-2024.</p>
                                      <div className="flex flex-wrap gap-2">
                                          <span className="bg-white border-2 border-violet-200 text-violet-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">Total Instalado: {reporteDiferenciaProyeccion.totales.real}</span>
                                          <span className="bg-white border-2 border-violet-200 text-violet-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">Proyectado Padrón: {reporteDiferenciaProyeccion.totales.proyectadoPadron}</span>
                                          <span className="bg-white border-2 border-violet-200 text-violet-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">Proyectado Lista: {reporteDiferenciaProyeccion.totales.proyectadoLista}</span>
                                          <span className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border-2 ${reporteDiferenciaProyeccion.totales.real - reporteDiferenciaProyeccion.totales.proyectadoPadron === 0 ? 'bg-emerald-100 border-emerald-300 text-emerald-700' : 'bg-red-100 border-red-300 text-red-700'}`}>Diferencia Total (vs Padrón): {reporteDiferenciaProyeccion.totales.real - reporteDiferenciaProyeccion.totales.proyectadoPadron > 0 ? '+' : ''}{reporteDiferenciaProyeccion.totales.real - reporteDiferenciaProyeccion.totales.proyectadoPadron}</span>
                                      </div>
                                      {reporteDiferenciaProyeccion.seccionesConDiferencia === 0 ? (
                                          <p className="text-xs mt-3 font-bold text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Todas las secciones coinciden con la proyección del sistema.</p>
                                      ) : (
                                          <>
                                              <p className="text-xs mt-3 font-bold text-violet-600">{reporteDiferenciaProyeccion.seccionesConDiferencia} de {reporteDiferenciaProyeccion.filas.length} secciones tienen diferencia con la proyección del sistema. Esta misma tabla se incluye como segunda hoja al exportar el "Listado Tipos de Domicilio":</p>
                                              <div className="overflow-x-auto mt-2 rounded-xl border-2 border-violet-200">
                                                  <table className="w-full text-left border-collapse min-w-[500px]">
                                                      <thead className="bg-oxford-500 text-white text-[9px] font-black uppercase">
                                                          <tr><th className="p-2">Sección</th><th className="p-2 text-center">Instalado</th><th className="p-2 text-center">Proy. Padrón</th><th className="p-2 text-center">Proy. Lista</th><th className="p-2 text-center">Dif. Padrón</th><th className="p-2 text-center">Dif. Lista</th></tr>
                                                      </thead>
                                                      <tbody className="text-xs font-bold divide-y divide-violet-100 bg-white">
                                                          {reporteDiferenciaProyeccion.filas.filter(r => r.difPadron !== 0 || r.difLista !== 0).map(r => (
                                                              <tr key={r.seccion}>
                                                                  <td className="p-2 text-slate-800">Sec {r.seccion}</td>
                                                                  <td className="p-2 text-center text-slate-600">{r.real}</td>
                                                                  <td className="p-2 text-center text-slate-600">{r.proyectadoPadron}</td>
                                                                  <td className="p-2 text-center text-slate-600">{r.proyectadoLista}</td>
                                                                  <td className={`p-2 text-center ${r.difPadron === 0 ? 'text-slate-400' : 'text-red-600'}`}>{r.difPadron > 0 ? '+' : ''}{r.difPadron}</td>
                                                                  <td className={`p-2 text-center ${r.difLista === 0 ? 'text-slate-400' : 'text-red-600'}`}>{r.difLista > 0 ? '+' : ''}{r.difLista}</td>
                                                              </tr>
                                                          ))}
                                                      </tbody>
                                                  </table>
                                              </div>
                                          </>
                                      )}
                                  </div>
                              )}
                          </div>
                      )}

                      {comparativo2024 && (
                          <div className="rounded-2xl border-2 border-sky-300 bg-sky-50 overflow-hidden">
                              <button onClick={() => setComparativo2024Expandido(v => !v)} className="w-full flex items-center justify-between gap-4 px-6 py-4 hover:bg-sky-100/50 transition-colors">
                                  <div className="flex items-center gap-3">
                                      {comparativo2024Expandido ? <ChevronUp className="w-5 h-5 text-sky-600 flex-shrink-0" /> : <ChevronDown className="w-5 h-5 text-sky-400 flex-shrink-0" />}
                                      <BarChart3 className="w-5 h-5 text-sky-600 flex-shrink-0" />
                                      <span className="text-sm font-black uppercase tracking-wide text-sky-700">Comparativo vs Proceso 2023-2024</span>
                                  </div>
                                  <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase border-2 bg-white border-sky-300 text-sky-700">
                                      +{comparativo2024.seccionesNuevas.length} nuevas · -{comparativo2024.seccionesDesaparecidas.length} desaparecidas
                                  </span>
                              </button>
                              {comparativo2024Expandido && (
                                  <div className="px-6 pb-6 space-y-4">
                                      <p className="text-xs font-bold text-sky-500">Compara ESTRUCTURA: qué tipos de casilla (Básicas, Contiguas, Extraordinarias, Especiales) y qué secciones había en el proceso 2023-2024 contra lo que tienes armado hoy. Es un comparativo histórico entre dos procesos, no de cantidades dentro de este mismo proceso. Esta misma información se incluye como hoja adicional al exportar "Listado Tipos de Domicilio", en el Resumen Distrital, y en su PDF.</p>
                                      {comparativo2024.codigosNoReconocidos.length > 0 && (
                                          <div className="bg-amber-50 border-2 border-amber-300 rounded-xl px-4 py-3 flex items-start gap-2">
                                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                              <p className="text-xs font-bold text-amber-800">{comparativo2024.codigosNoReconocidos.length} código(s) de casilla del archivo 2023-2024 no se reconocieron y no entraron en el conteo por tipo: {comparativo2024.codigosNoReconocidos.join(' · ')}</p>
                                          </div>
                                      )}
                                      <div className="flex flex-wrap gap-2">
                                          <span className="bg-white border-2 border-sky-200 text-sky-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">Secciones 2024: {comparativo2024.totalSecciones2024}</span>
                                          <span className="bg-white border-2 border-sky-200 text-sky-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">Secciones hoy: {comparativo2024.totalSeccionesActual}</span>
                                          <span className="bg-emerald-100 border-2 border-emerald-300 text-emerald-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">+{comparativo2024.seccionesNuevas.length} secciones nuevas</span>
                                          <span className="bg-red-100 border-2 border-red-300 text-red-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase">-{comparativo2024.seccionesDesaparecidas.length} secciones desaparecidas</span>
                                      </div>

                                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                          {[['Básicas', 'basicas'], ['Contiguas', 'contiguas'], ['Extraordinarias', 'extraordinarias'], ['Extra. Contiguas', 'extraordinariasContiguas'], ['Especiales', 'especiales']].map(([label, key]) => (
                                              <div key={key} className="bg-white rounded-xl border-2 border-sky-200 px-3 py-3 flex flex-col items-center">
                                                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 text-center">{label}</p>
                                                  <p className="text-lg font-black text-slate-800 mt-0.5">{comparativo2024.conteoActual[key]} <span className="text-xs text-slate-400 font-bold">vs {comparativo2024.conteo2024[key]}</span></p>
                                                  <span className={`mt-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${comparativo2024.diffs[key] === 0 ? 'bg-slate-100 text-slate-500' : comparativo2024.diffs[key] > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{comparativo2024.diffs[key] > 0 ? '+' : ''}{comparativo2024.diffs[key]}</span>
                                              </div>
                                          ))}
                                      </div>

                                      {(comparativo2024.seccionesNuevas.length > 0 || comparativo2024.seccionesDesaparecidas.length > 0) && (
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                              {comparativo2024.seccionesNuevas.length > 0 && (
                                                  <div className="bg-white rounded-xl border-2 border-emerald-200 p-3">
                                                      <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 mb-2">Secciones nuevas ({comparativo2024.seccionesNuevas.length})</p>
                                                      <div className="flex flex-wrap gap-1.5">
                                                          {comparativo2024.seccionesNuevas.map(s => <span key={s} className="bg-emerald-50 text-emerald-700 px-2 py-1 rounded-lg text-[10px] font-bold">{s}</span>)}
                                                      </div>
                                                  </div>
                                              )}
                                              {comparativo2024.seccionesDesaparecidas.length > 0 && (
                                                  <div className="bg-white rounded-xl border-2 border-red-200 p-3">
                                                      <p className="text-[9px] font-black uppercase tracking-widest text-red-600 mb-2">Secciones desaparecidas ({comparativo2024.seccionesDesaparecidas.length})</p>
                                                      <div className="flex flex-wrap gap-1.5">
                                                          {comparativo2024.seccionesDesaparecidas.map(s => <span key={s} className="bg-red-50 text-red-700 px-2 py-1 rounded-lg text-[10px] font-bold">{s}</span>)}
                                                      </div>
                                                  </div>
                                              )}
                                          </div>
                                      )}
                                  </div>
                              )}
                          </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="relative max-w-xs w-full">
                              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                              <input type="text" placeholder="Buscar sección..." className="pl-9 pr-4 py-2.5 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-full focus:ring-2 focus:ring-pink-500 shadow-sm text-slate-800" value={busquedaUbicacion} onChange={e => setBusquedaUbicacion(e.target.value)} />
                          </div>
                          <div className="flex flex-wrap gap-2">
                              <button onClick={() => setFiltroEstadoUbicacion(prev => prev === 'completo' ? 'todas' : 'completo')} className={`px-4 py-2 rounded-full text-[10px] font-black uppercase transition-all ${filtroEstadoUbicacion === 'completo' ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-300' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'}`}>{seccionesUbicacion.filter(s => s.estado.startsWith('completo')).length} Completas</button>
                              <button onClick={() => setFiltroEstadoUbicacion(prev => prev === 'parcial' ? 'todas' : 'parcial')} className={`px-4 py-2 rounded-full text-[10px] font-black uppercase transition-all ${filtroEstadoUbicacion === 'parcial' ? 'bg-amber-500 text-white shadow-md ring-2 ring-amber-300' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}>{seccionesUbicacion.filter(s => s.estado === 'parcial').length} Parciales</button>
                              <button onClick={() => setFiltroEstadoUbicacion(prev => prev === 'sin_asignar' ? 'todas' : 'sin_asignar')} className={`px-4 py-2 rounded-full text-[10px] font-black uppercase transition-all ${filtroEstadoUbicacion === 'sin_asignar' ? 'bg-slate-700 text-white shadow-md ring-2 ring-slate-400' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}>{seccionesUbicacion.filter(s => s.estado === 'sin_asignar').length} Sin Asignar</button>
                          </div>
                      </div>

                      <div className="space-y-4">
                          {gruposUbicacionMostrados.map(grupo => {
                              const isOpen = !!seccionesUbicacionExpandidas[grupo.seccion];
                              const estiloEstado = grupo.estado === 'completo_unico' ? 'bg-emerald-100 text-emerald-700' : grupo.estado === 'completo_multiple' ? 'bg-sky-100 text-sky-700' : grupo.estado === 'parcial' ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600';
                              const textoEstado = grupo.estado === 'completo_unico' ? 'Un domicilio para toda la sección' : grupo.estado === 'completo_multiple' ? `${grupo.domiciliosUnicos} domicilios distintos` : grupo.estado === 'parcial' ? `${grupo.asignadas}/${grupo.total} asignadas` : 'Sin asignar';
                              return (
                                  <div key={grupo.seccion} className="bg-white rounded-3xl shadow-sm border-2 border-slate-300 overflow-hidden">
                                      <button onClick={() => setSeccionesUbicacionExpandidas(prev => ({ ...prev, [grupo.seccion]: !prev[grupo.seccion] }))} className="w-full flex items-center justify-between px-6 py-5 hover:bg-slate-50 transition-colors">
                                          <div className="flex items-center gap-3">
                                              {isOpen ? <ChevronUp className="w-5 h-5 text-pink-600 flex-shrink-0" /> : <ChevronDown className="w-5 h-5 text-slate-400 flex-shrink-0" />}
                                              <span className="text-base font-black uppercase text-slate-800">Sec {f4(grupo.seccion)}</span>
                                              <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${estiloEstado}`}>{textoEstado}</span>
                                          </div>
                                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{grupo.total} casilla{grupo.total !== 1 ? 's' : ''}</span>
                                      </button>
                                      {isOpen && (
                                          <div className="px-6 pb-6 space-y-3">
                                              <div className="flex justify-end gap-2">
                                                  {grupo.totalFaltantesCompletables > 0 && (
                                                      <button onClick={() => completarClustersAutomaticamente(grupo.clustersCompletables)} title="Copia el domicilio ya asignado a las casillas faltantes, sólo dentro del mismo grupo físico (básica+contiguas, cada extraordinaria o cada especial por separado)" className="text-[10px] font-black uppercase bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg flex items-center gap-2"><Copy className="w-3.5 h-3.5" /> Completar automáticamente ({grupo.totalFaltantesCompletables})</button>
                                                  )}
                                                  <button onClick={() => { setSeleccionUbicacion(grupo.casillas.map(c => c.clave)); setModalUbicacionConfig({ isOpen: true, claves: grupo.casillas.map(c => c.clave) }); }} className="text-[10px] font-black uppercase bg-oxford-500 hover:bg-oxford-600 text-white px-4 py-2 rounded-lg flex items-center gap-2"><Home className="w-3.5 h-3.5" /> Un domicilio para toda la sección</button>
                                              </div>
                                              {grupo.casillas.map(c => (
                                                  <div key={c.clave} className={`flex flex-wrap items-center gap-3 p-4 rounded-2xl border-2 ${seleccionUbicacion.includes(c.clave) ? 'border-pink-400 bg-beige-100' : 'border-slate-200 bg-slate-50'}`}>
                                                      <input type="checkbox" className="w-4 h-4 accent-pink-600" checked={seleccionUbicacion.includes(c.clave)} onChange={() => setSeleccionUbicacion(prev => prev.includes(c.clave) ? prev.filter(x => x !== c.clave) : [...prev, c.clave])} />
                                                      <span className="bg-oxford-500 text-white px-2.5 py-1 rounded-lg text-xs font-black">{c.nombre}</span>
                                                      <div className="flex-1 min-w-[200px]">
                                                          {c.dom ? (
                                                              <div className="text-xs">
                                                                  <span className="font-black text-slate-800">{c.dom.tipoDomicilio || 'SIN TIPO'}</span>
                                                                  <span className="text-slate-500"> — {c.dom.domicilio || 'sin dirección'}</span>
                                                                  {c.dom.ubicacion && <p className="text-slate-400 text-[11px]">{c.dom.ubicacion}</p>}
                                                              </div>
                                                          ) : (
                                                              <span className="text-xs font-bold text-slate-400">Sin asignar</span>
                                                          )}
                                                      </div>
                                                      <div className="flex gap-2">
                                                          <button onClick={() => { setSeleccionUbicacion([c.clave]); setModalUbicacionConfig({ isOpen: true, claves: [c.clave], prefill: c.dom }); }} className="text-slate-500 hover:text-pink-600 p-2 rounded-lg hover:bg-white transition-all" title="Editar"><Pencil className="w-4 h-4" /></button>
                                                          {grupo.casillas.some(other => other.clave !== c.clave && other.grupoFisico === c.grupoFisico && other.asign) && (
                                                              <button onClick={() => { const origen = grupo.casillas.find(other => other.clave !== c.clave && other.grupoFisico === c.grupoFisico && other.asign); if (origen) copiarDomicilioDeCasilla(origen.clave, [c.clave]); }} className="text-slate-500 hover:text-pink-600 p-2 rounded-lg hover:bg-white transition-all" title="Copiar domicilio de otra casilla del mismo grupo físico (básica+contiguas, o la misma extraordinaria/especial)"><Copy className="w-4 h-4" /></button>
                                                          )}
                                                          {c.asign && (
                                                              <button onClick={() => confirmarBorrado(`Vas a borrar el domicilio asignado a la casilla ${c.clave}. Tendrás que volver a asignarlo.`, () => borrarDomicilioDeCasilla(c.clave))} className="text-slate-500 hover:text-red-600 p-2 rounded-lg hover:bg-white transition-all" title="Borrar domicilio de esta casilla"><Trash2 className="w-4 h-4" /></button>
                                                          )}
                                                      </div>
                                                  </div>
                                              ))}
                                          </div>
                                      )}
                                  </div>
                              );
                          })}
                      </div>

                      {seleccionUbicacion.length > 0 && !modalUbicacionConfig.isOpen && (
                          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-oxford-500 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-4 z-50">
                              <span className="text-xs font-black uppercase">{seleccionUbicacion.length} casilla(s) seleccionada(s)</span>
                              <button onClick={() => setModalUbicacionConfig({ isOpen: true, claves: seleccionUbicacion })} className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-xl text-xs font-black uppercase">Asignar Domicilio</button>
                              <button onClick={() => setSeleccionUbicacion([])} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                          </div>
                      )}
                      </>
                      )}

                  </div>
          </div>
          )}
      </div>
    </div>
  );

  const renderExtraordinarias = () => (
    <>
      <div className="lg:col-span-4 border-r border-slate-200 bg-white p-6 overflow-y-auto shadow-inner text-left">
        <h2 className="text-xl font-black tracking-tight uppercase text-oxford-700 mb-6">ARMADO DE EXTRAORDINARIAS</h2>

        <div className="bg-beige-100/50 p-6 rounded-3xl border-2 border-beige-300 space-y-6 shadow-sm text-left">
          <div className="flex items-center justify-between border-b-2 border-pink-100 pb-3 text-left">
              <h3 className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full text-left"><Settings2 className="w-4 h-4" /> Mesa de armado</h3>
          </div>
          <div className="space-y-5 text-left">
            {errorMessage && ( <div className="p-4 bg-red-50 border-2 border-red-200 rounded-xl flex items-start gap-3 shadow-sm text-left"><ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5 text-left" /><p className="text-xs font-bold text-red-800 leading-tight text-left">{errorMessage}</p><button onClick={()=>setErrorMessage(null)}><X className="w-4 h-4 text-red-400 text-left" /></button></div> )}
            {successMessage && ( <div className="p-4 bg-emerald-50 border-2 border-emerald-200 rounded-xl flex items-start gap-3 text-left shadow-sm"><CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" /><p className="text-xs font-bold text-emerald-800 leading-tight text-left">{successMessage}</p><button onClick={()=>setSuccessMessage(null)}><X className="w-4 h-4 text-emerald-400" /></button></div> )}

            {/* PASO 1: ¿Qué quieres hacer? — siempre visible, se puede cambiar en cualquier momento */}
            <div className="space-y-2.5 text-left">
              <p className="text-[11px] font-black uppercase text-slate-500 ml-1 flex items-center gap-2 text-left"><span className="w-5 h-5 rounded-full bg-oxford-500 text-white ring-1 ring-beige-300/50 flex items-center justify-center text-[10px] shrink-0">1</span> ¿Qué quieres hacer?</p>
              <div className="grid grid-cols-1 gap-2.5 text-left">
                  <button onClick={() => setForm(f => f.rol === 'sede' ? f : ({ ...f, rol: 'sede', seccionOrigen: '', localidad: '', manzanasSeleccionadas: [] }))} className={`flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition-all ${form.rol === 'sede' ? 'bg-pink-600 border-pink-700 text-white shadow-md' : 'bg-white border-slate-200 text-slate-700 hover:border-beige-400'}`}>
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${form.rol === 'sede' ? 'bg-white/20' : 'bg-beige-100'}`}><Plus className={`w-5 h-5 ${form.rol === 'sede' ? 'text-white' : 'text-pink-600'}`} /></div>
                      <div className="text-left">
                          <p className="text-sm font-black uppercase text-left">Crear una casilla nueva</p>
                          <p className={`text-[10px] font-bold text-left ${form.rol === 'sede' ? 'text-pink-100' : 'text-slate-400'}`}>Le pones un número (E1, E2...) y eliges su manzana sede</p>
                      </div>
                  </button>
                  <button onClick={() => sedesActivas.length > 0 && setForm(f => f.rol === 'alimentadora' ? f : ({ ...f, rol: 'alimentadora', seccionOrigen: '', localidad: '', manzanasSeleccionadas: [] }))} disabled={sedesActivas.length === 0} className={`flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition-all ${form.rol === 'alimentadora' ? 'bg-pink-600 border-pink-700 text-white shadow-md' : sedesActivas.length === 0 ? 'bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed' : 'bg-white border-slate-200 text-slate-700 hover:border-beige-400'}`}>
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${form.rol === 'alimentadora' ? 'bg-white/20' : 'bg-beige-100'}`}><Building2 className={`w-5 h-5 ${form.rol === 'alimentadora' ? 'text-white' : sedesActivas.length === 0 ? 'text-slate-300' : 'text-pink-600'}`} /></div>
                      <div className="text-left">
                          <p className="text-sm font-black uppercase text-left">Agregar manzanas a una casilla ya creada</p>
                          <p className={`text-[10px] font-bold text-left ${form.rol === 'alimentadora' ? 'text-pink-100' : 'text-slate-400'}`}>{sedesActivas.length === 0 ? 'Primero crea una casilla nueva (opción de arriba)' : 'Suma más manzanas a su Padrón y Lista'}</p>
                      </div>
                  </button>
              </div>
            </div>

            {/* PASO 2: depende de qué se eligió arriba */}
            {form.rol === 'sede' && (
              <div className="space-y-2.5 text-left">
                  <p className="text-[11px] font-black uppercase text-slate-500 ml-1 flex items-center gap-2 text-left"><span className="w-5 h-5 rounded-full bg-oxford-500 text-white ring-1 ring-beige-300/50 flex items-center justify-center text-[10px] shrink-0">2</span> ¿Qué número de casilla es?</p>
                  <select className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-left text-slate-800" value={form.tipoElegido} onChange={e => setForm({...form, tipoElegido: e.target.value})}>
                      {Array.from({length:60},(_,i)=>`E${i+1}`).map(e=><option key={e} value={e}>{e}</option>)}
                  </select>
              </div>
            )}
            {form.rol === 'alimentadora' && (
              <div className="space-y-2.5 text-left">
                  <p className="text-[11px] font-black uppercase text-slate-500 ml-1 flex items-center gap-2 text-left"><span className="w-5 h-5 rounded-full bg-oxford-500 text-white ring-1 ring-beige-300/50 flex items-center justify-center text-[10px] shrink-0">2</span> ¿A cuál casilla le vas a agregar manzanas?</p>
                  <select className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-left text-slate-800" value={form.casillaUidDestino} onChange={e => { const destino = sedesActivas.find(c => String(c.uid) === e.target.value); setForm({...form, casillaUidDestino: e.target.value, seccionOrigen: destino ? String(destino.sede.seccion) : '', localidad: '', manzanasSeleccionadas: []}); }}>
                      <option value="">-- Elige una casilla --</option>
                      {sedesActivas.map(c=><option key={c.uid} value={c.uid}>{String(c.tipo)} · Sección {f4(c.sede?.seccion)} · Sede Mz {f4(c.sede?.manzana)}</option>)}
                  </select>
              </div>
            )}

            {/* PASO 3: localidad + manzanas, ya con la sección resuelta (fija si es alimentadora) */}
            {((form.rol === 'sede' && form.tipoElegido) || (form.rol === 'alimentadora' && form.casillaUidDestino)) && (
              <div className="space-y-5 text-left">
                <div className="space-y-2.5 text-left">
                  <p className="text-[11px] font-black uppercase text-slate-500 ml-1 flex items-center gap-2 text-left"><span className="w-5 h-5 rounded-full bg-oxford-500 text-white ring-1 ring-beige-300/50 flex items-center justify-center text-[10px] shrink-0">3</span> ¿En qué localidad {form.rol === 'sede' ? 'está la manzana' : 'están las manzanas'}?</p>
                  <div className="grid grid-cols-2 gap-4 text-left">
                      {form.rol === 'sede' ? (
                          <div className="space-y-1.5 text-left">
                              <label className="text-[10px] font-bold text-slate-400 ml-1 text-left">Sección</label>
                              <select className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-left text-slate-800" value={form.seccionOrigen} onChange={e => setForm({...form, seccionOrigen: e.target.value, localidad: "", manzanasSeleccionadas: []})}>
                                  <option value="">-- SEC --</option>
                                  {sectionsPorNumero.map(s => <option key={s} value={s}>{f4(s)}</option>)}
                              </select>
                          </div>
                      ) : (
                          <div className="space-y-1.5 text-left">
                              <label className="text-[10px] font-bold text-slate-400 ml-1 text-left">Sección</label>
                              <div className="w-full bg-slate-100 border-2 border-slate-200 rounded-xl px-3 py-3 text-sm font-black text-slate-500 text-left" title="Se fija sola: una casilla solo puede tener manzanas de su misma sección">Sec. {f4(form.seccionOrigen)} (fija)</div>
                          </div>
                      )}
                      <div className="space-y-1.5 text-left">
                          <label className="text-[10px] font-bold text-slate-400 ml-1 text-left">Localidad</label>
                          <select className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none text-left text-slate-800 disabled:bg-slate-100 disabled:text-slate-400" disabled={!form.seccionOrigen} value={form.localidad} onChange={e => setForm({...form, localidad: e.target.value, manzanasSeleccionadas: []})}>
                              <option value="">-- LOC --</option>
                              {localidadesDisp.map(l => {
                                  const nombre = catalogoLocalidades[`${Number(municipioSeccionOrigen)}-${Number(l)}`] || '';
                                  const info = resumenLocalidadesMesa[l];
                                  const nota = !info ? '' : info.padron === 0 ? ' · SIN ELECTORES' : info.ceros > 0 ? ` · ${info.ceros} mz en 0` : '';
                                  return <option key={l} value={l}>{f4(l)}{nombre ? ` — ${nombre}` : ''}{nota}</option>;
                              })}
                          </select>
                      </div>
                  </div>
                </div>

                {form.localidad && (
                <div className="space-y-2.5 text-left">
                  <p className="text-[11px] font-black uppercase text-slate-500 ml-1 flex items-center gap-2 text-left"><span className="w-5 h-5 rounded-full bg-oxford-500 text-white ring-1 ring-beige-300/50 flex items-center justify-center text-[10px] shrink-0">4</span> {form.rol === 'sede' ? 'Elige la manzana sede' : 'Elige una o varias manzanas'}</p>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5 max-h-[220px] overflow-y-auto p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-inner custom-scrollbar text-left">{manzanasTablero.map(m => {
                      const assign = getMzAssignment(m.id);
                      const isSelected = form.manzanasSeleccionadas.some(sm => sm.id === m.id);
                      let tileClasses;
                      if (isSelected) tileClasses = 'border-pink-600 bg-beige-100 scale-105 z-10 shadow-md text-pink-800';
                      else if (assign?.type === 'sede') tileClasses = 'bg-pink-800 border-pink-900 text-white shadow-md';
                      else if (assign?.type === 'alimentadora') tileClasses = 'bg-beige-200 border-beige-400 text-oxford-700 shadow-inner';
                      else if ((parseInt(m.padron) || 0) === 0 && (parseInt(m.lista) || 0) === 0) tileClasses = 'bg-white border-dashed border-amber-300 text-slate-500 hover:bg-amber-50';
                      else tileClasses = 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white';
                      return (<button key={m.id} title={m.nombreLocalidad || catalogoLocalidades[`${Number(m.municipio)}-${Number(m.localidad)}`] || ''} onClick={() => toggleManzanaSeleccionada(m)} className={`flex flex-col items-center p-3 rounded-xl border-2 text-[10px] font-black transition-all relative ${tileClasses}`}><span className={`mb-1 font-mono text-[8px] text-left ${assign?.type === 'sede' && !isSelected ? 'text-pink-200' : 'opacity-50'}`}>MZ</span><span className="text-sm">{f4(m.manzana)}</span><span className={`text-[9px] font-bold mt-0.5 ${assign?.type === 'sede' && !isSelected ? 'text-pink-200' : (parseInt(m.padron) || 0) === 0 ? 'text-amber-700' : 'text-slate-400'}`}>{(parseInt(m.padron) || 0) === 0 ? '0 elect.' : `P ${parseInt(m.padron) || 0}`}</span>{isSelected && <div className="absolute -top-2 -left-2 bg-pink-600 text-white rounded-full p-1 shadow-sm text-left"><CheckCircle2 className="w-3 h-3" /></div>}{assign?.type === 'alimentadora' && !isSelected && <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-oxford-500 border-2 border-white shadow-sm text-left"></div>}</button>);
                  })}</div>
                  {manzanasTablero.some(m => (parseInt(m.padron) || 0) === 0 && (parseInt(m.lista) || 0) === 0) && (
                    <p className="text-[10px] font-bold text-slate-500 ml-1 flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded border-2 border-dashed border-amber-400 shrink-0"></span> Borde punteado: manzana con 0 electores en el padrón (dada de alta en cartografía). Sí se puede asignar.</p>
                  )}
                </div>
                )}

                {form.manzanasSeleccionadas.length > 0 && (
                  <div className="p-5 bg-oxford-500 rounded-3xl text-white space-y-4 shadow-xl border-b-4 border-pink-600 text-left">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-pink-200 text-left">Vas a hacer esto</p>
                    <p className="text-sm font-bold leading-relaxed text-left">
                      {form.rol === 'sede'
                          ? <>Crear la casilla <span className="text-pink-300 font-black">{form.tipoElegido}</span> en la Sección <span className="text-pink-300 font-black">{f4(form.seccionOrigen)}</span>, con la manzana <span className="text-pink-300 font-black">{f4(form.manzanasSeleccionadas[0]?.manzana)}</span> como su sede.</>
                          : <>Agregar <span className="text-pink-300 font-black">{form.manzanasSeleccionadas.length} manzana{form.manzanasSeleccionadas.length === 1 ? '' : 's'}</span> a la casilla <span className="text-pink-300 font-black">{sedesActivas.find(c => String(c.uid) === String(form.casillaUidDestino))?.tipo}</span> (Sección {f4(form.seccionOrigen)}).</>
                      }
                    </p>
                    <div className="flex justify-between items-center border-t border-slate-700 pt-4 text-left">
                       <div className="text-left"><p className="text-[9px] font-black uppercase tracking-[0.2em] text-pink-200 text-left">Suma de esta selección</p><h4 className="text-lg font-black text-left text-white">P: {totalesSeleccion.padron.toLocaleString()} · L: {totalesSeleccion.lista.toLocaleString()}</h4></div>
                    </div>
                    <button onClick={ejecutarAsignacion} className="w-full bg-white text-slate-900 font-black py-4 rounded-xl uppercase text-[11px] tracking-widest hover:bg-beige-100 shadow-md active:scale-95 transition-all text-left flex justify-center items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Confirmar</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-8 p-8 overflow-y-auto bg-slate-50 relative text-left">
        <div className="flex flex-wrap justify-between items-start gap-y-4 mb-8 px-2 sticky top-0 bg-slate-50/90 backdrop-blur z-40 pb-4 border-b-2 border-slate-200 text-left">
          <div className="w-full flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 w-fit flex-wrap mb-1">
              {[
                  { key: 'poligonos', label: 'Polígonos Guardados', icon: LayoutGrid },
                  { key: 'basica', label: 'Sede de la Básica', icon: MapPin, badge: basicaSedeCandidatas.filter(s => !basicaSedePorSeccion[s.seccion]).length },
                  { key: 'ceros', label: `Manzanas en 0${manzanasEnCero.total ? ` (${manzanasEnCero.total})` : ''}`, icon: MinusCircle },
              ].map(tab => {
                  const Icon = tab.icon;
                  const isActive = extraordinariasTab === tab.key;
                  return (
                      <button key={tab.key} onClick={() => setExtraordinariasTab(tab.key)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all cursor-pointer ${isActive ? 'bg-violet-600 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-white'}`}>
                          <Icon className="w-3.5 h-3.5" /> {tab.label}
                          {!!tab.badge && <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] ${isActive ? 'bg-white text-pink-600' : 'bg-amber-100 text-amber-700'}`}>{tab.badge}</span>}
                      </button>
                  );
              })}
          </div>
          {extraordinariasTab === 'poligonos' && (
          <div className="w-full flex flex-col gap-4 text-left">
            {/* FILA 1 — título + la única acción destacada: ¿qué sigue? */}
            <div className="flex flex-wrap items-center justify-between gap-4 text-left">
               <h2 className="text-2xl font-black tracking-tight uppercase text-slate-800 leading-none text-left">POLÍGONOS GUARDADOS</h2>
               <button onClick={() => setModalSiguientePaso(true)} className="bg-pink-600 hover:bg-pink-700 text-white px-5 py-3 rounded-2xl shadow-lg active:scale-95 transition-all flex items-center gap-3 text-left relative z-40">
                  <Flag className="w-6 h-6 text-pink-200 shrink-0" />
                  <span className="text-left leading-tight">
                      <span className="block text-sm font-black uppercase">¿Ya terminaste de armar?</span>
                      <span className="block text-[9px] font-bold uppercase text-pink-200 tracking-wide">Revisa qué sigue</span>
                  </span>
               </button>
            </div>

            {/* FILA 2 — barra de herramientas: buscar/estado a la izquierda, validar a la derecha */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border-2 border-slate-100 rounded-2xl px-4 py-3 text-left">
              <div className="flex flex-wrap items-center gap-2 text-left">
                <div className="relative text-left"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-left" /><input type="text" placeholder="Filtrar..." className="pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-48 focus:ring-2 focus:ring-pink-500 text-left text-slate-800" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}/></div>
                <span className="w-px h-6 bg-slate-200 mx-0.5"></span>
                <div className={`inline-flex items-center gap-2 w-max px-3 py-2 rounded-full text-left ${totalCasillasDistrito.exPadron !== totalCasillasDistrito.exLista ? 'bg-amber-50 border-2 border-amber-300 text-amber-800' : 'bg-white border-2 border-slate-200 text-slate-600'}`}>
                  <Hash className="w-3.5 h-3.5 text-left shrink-0" />
                  <span className="text-[10px] font-black uppercase text-left tracking-wider">
                    Extraordinarias: {sedesActivas.length}{sedesActivas.some(c => !extraTieneElectores(c)) ? ` (${sedesActivas.filter(c => !extraTieneElectores(c)).length} no instala)` : ''} · Contiguas: {desgloseTiposCasilla.extraordinariasContiguas} · P:{totalCasillasDistrito.exPadron} L:{totalCasillasDistrito.exLista}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-left">
                <button onClick={() => setDetalleConflictosAbierto(v => !v)} className={`px-3.5 py-2 rounded-full flex items-center gap-1.5 text-left active:scale-95 transition-all border-2 ${conflictosDiseno.total === 0 ? 'bg-white border-slate-200 text-slate-500' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
                  {conflictosDiseno.total === 0 ? <CheckCircle2 className="w-3.5 h-3.5 text-left" /> : <AlertTriangle className="w-3.5 h-3.5 text-left" />}
                  <span className="text-[10px] font-black uppercase text-left tracking-wider">
                    Armado vs Padrón: {conflictosDiseno.total === 0 ? 'Correcto' : `${conflictosDiseno.total} Diferencias`}
                  </span>
                  {detalleConflictosAbierto ? <ChevronUp className="w-3.5 h-3.5 text-left" /> : <ChevronDown className="w-3.5 h-3.5 text-left opacity-70" />}
                </button>
                <button onClick={exportarValidacionManzanas} className="bg-slate-700 hover:bg-oxford-600 text-white px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition-all text-left relative z-40"><FileDown className="w-3.5 h-3.5 text-left" /><span className="text-[10px] font-black uppercase text-left tracking-wider">Validar Manzanas</span></button>
              </div>
            </div>
          </div>
          )}
          {extraordinariasTab === 'ceros' && (
          <div className="w-full flex flex-col gap-3 text-left">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-black tracking-tight uppercase text-slate-800 leading-none">MANZANAS EN 0</h2>
              {manzanasEnCero.total > 0 && <button onClick={exportarManzanasEnCero} className="flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border-2 border-slate-200 px-3 py-2 rounded-xl text-[10px] font-black uppercase"><FileDown className="w-3.5 h-3.5" /> Excel</button>}
            </div>
            <p className="text-[11px] font-bold text-slate-500">Manzanas dadas de alta en cartografía con 0 electores en el padrón cargado, y dónde quedó cada una. Sí se pueden asignar a una extraordinaria; si una extraordinaria queda solo con manzanas en 0, no instala.</p>
            <div className="flex flex-wrap gap-2">
              {[[`${manzanasEnCero.total} manzanas en 0`, 'bg-slate-100 border-slate-200 text-slate-700'], [`${manzanasEnCero.secciones.length} secciones`, 'bg-slate-100 border-slate-200 text-slate-700'], [`${manzanasEnCero.localidadesSinElectores} localidades sin electores`, 'bg-amber-50 border-amber-300 text-amber-800'], [`${manzanasEnCero.enExtra} en extraordinarias`, 'bg-white border-slate-200 text-slate-600'], [`${manzanasEnCero.enBasica} en básicas`, 'bg-white border-slate-200 text-slate-600']].map(([t, c]) => <span key={t} className={`border-2 px-3 py-1 rounded-full text-[10px] font-black uppercase ${c}`}>{t}</span>)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="text" placeholder="Buscar sección..." className="pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-48 focus:ring-2 focus:ring-pink-500 text-slate-800" value={busquedaCeros} onChange={e => setBusquedaCeros(e.target.value)} /></div>
              <select value={filtroCeros} onChange={e => setFiltroCeros(e.target.value)} className="bg-white border-2 border-slate-300 rounded-full px-3 py-2 text-xs font-bold text-slate-700 outline-none">
                <option value="todas">Todas las secciones</option>
                <option value="conExtra">Secciones con extraordinaria</option>
                <option value="sinExtra">Secciones sin extraordinaria</option>
              </select>
            </div>
          </div>
          )}
          {extraordinariasTab === 'basica' && (
          <>
          <div className="flex flex-col gap-2 text-left">
            <div className="flex items-center gap-4 text-left">
               <h2 className="text-2xl font-black tracking-tight uppercase text-slate-800 leading-none text-left">SEDE DE LA BÁSICA</h2>
               <div className="relative text-left"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-left" /><input type="text" placeholder="Buscar sección..." className="pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-full text-xs font-bold outline-none w-56 focus:ring-2 focus:ring-pink-500 shadow-sm text-left text-slate-800" value={busquedaBasicaSede} onChange={e => setBusquedaBasicaSede(e.target.value)}/></div>
            </div>
            {(() => {
              const totalBasica = basicaSedeCandidatas.length;
              const confirmadasBasica = basicaSedeCandidatas.filter(s => !!basicaSedePorSeccion[s.seccion]).length;
              const pendientesBasica = totalBasica - confirmadasBasica;
              return (
                <div className={`inline-flex items-center gap-2 w-max px-3 py-1.5 rounded-full text-left ${pendientesBasica === 0 ? 'bg-emerald-50 border-2 border-emerald-200 text-emerald-700' : 'bg-white border-2 border-amber-200 text-amber-700'}`}>
                  <Hash className="w-3.5 h-3.5 text-left shrink-0" />
                  <span className="text-[10px] font-black uppercase text-left tracking-wider">
                    Confirmadas: {confirmadasBasica} · Pendientes: {pendientesBasica} · Total: {totalBasica}
                  </span>
                </div>
              );
            })()}
            <p className="text-[10px] text-slate-400 text-left">Secciones con extraordinaria armada — elige y confirma cuál manzana sobrante es la sede de su básica.</p>
          </div>
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-left">
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Ocultar confirmadas</span>
            <button type="button" onClick={() => setOcultarBasicaConfirmadas(v => !v)} className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${ocultarBasicaConfirmadas ? 'bg-pink-600' : 'bg-slate-300'}`}>
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${ocultarBasicaConfirmadas ? 'translate-x-4' : ''}`}></span>
            </button>
          </label>
          </>
          )}
        </div>

        {/* Avisos de "Armado vs Padrón" e importación: van aquí, bajo la barra que los abre, y
            ocupan solo lo que miden (antes eran una fila de toda la pantalla y se estiraban). */}
        {extraordinariasTab === 'poligonos' && (
          <>
            {seccionesSinBasica.length > 0 && (
                          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-5 py-3 mb-3 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <p className="text-xs font-bold text-amber-800">Sección(es) sin básica: {seccionesSinBasica.map(f4).join(', ')}. Todos sus electores están en extraordinarias, y primero es la básica: deja en la básica al menos una manzana con electores (quítala de la extraordinaria en Polígonos guardados).</p>
                          </div>
                      )}
            <AvisoImportacionJSON aviso={importJsonAvisos} onClose={() => setImportJsonAvisos(null)} onExportar={exportarReporteImportacionJSON} />
            <AlertaConflictosDiseno conflictos={conflictosDiseno} expandido={detalleConflictosAbierto} onToggle={() => setDetalleConflictosAbierto(v => !v)} onExportar={exportarReporteConflictosDiseno} onQuitar={quitarManzanaFaltante} delRepositorio={manzanasDelRepositorio} />
          </>
        )}

        {extraordinariasTab === 'poligonos' && especialesOrdenadas.length > 0 && (
          <button onClick={() => { setView('final'); setProyeccionTab('listado'); abrirCasillasEspeciales(); }} className="w-full mb-3 flex items-center justify-between gap-3 bg-white border-2 border-slate-200 hover:border-slate-300 rounded-xl px-4 py-2.5 text-left transition-colors">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-600"><Star className="w-4 h-4 text-beige-600" /> {especialesOrdenadas.length} casilla(s) especial(es) en el distrito · se administran en Proyección → Casillas especiales</span>
            <span className="text-[10px] font-black uppercase text-pink-600 flex items-center gap-1 shrink-0">Ver <ArrowRight className="w-3.5 h-3.5" /></span>
          </button>
        )}
        {extraordinariasTab === 'poligonos' && (
        <div className="flex flex-col gap-3 pb-24 text-left">
          {sortedCasillasGlobales.filter(c => !String(c.tipo).toUpperCase().startsWith('S')).length === 0 ? ( <div className="h-[50vh] border-4 border-dashed border-slate-300 rounded-[3rem] flex flex-col items-center justify-center opacity-50 text-center p-8 text-slate-500 text-left bg-white shadow-sm text-lg font-bold">Inicia configurando una sede extraordinaria en la Mesa de Armado.</div> ) : (
            sortedCasillasGlobales.filter(c => !String(c.tipo).toUpperCase().startsWith('S')).filter(c => String(c.tipo).toLowerCase().includes(searchQuery.toLowerCase()) || String(c.sede?.seccion).toLowerCase().includes(searchQuery.toLowerCase())).map(c => {
                const stats = calcularProyeccion(c);
                const isEspecial = String(c.tipo).startsWith('S');
                const isExpanded = casillasExpandidas.has(String(c.uid));

                return (
                  <div key={c.uid} className={`bg-white border-2 ${stats.variacion ? 'border-red-400' : isEspecial ? 'border-slate-300' : 'border-slate-300'} rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col group text-left`}>
                    <div onClick={() => toggleCasillaExpandida(c.uid)} className={`px-3 py-2.5 flex justify-between items-center text-left cursor-pointer select-none ${isExpanded ? 'border-b-2' : ''} ${stats.variacion ? 'bg-red-50 border-red-200' : isEspecial ? 'bg-slate-100 border-slate-200' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="flex items-center gap-2 text-left min-w-0">
                            <span className={`${isEspecial ? 'bg-oxford-500 text-white' : 'bg-pink-600 text-white'} px-2 py-0.5 rounded-md font-black text-sm text-left shadow-sm shrink-0`}>{String(c.tipo)}</span>
                            <p className="text-sm font-black uppercase text-slate-700 text-left tracking-widest shrink-0">SEC. {f4(c.sede?.seccion)}</p>
                            {!isEspecial && (nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad) && (
                                <p className="text-xs font-bold text-slate-400 truncate min-w-0" title={nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad}>· {nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad}</p>
                            )}
                            {!isExpanded && (
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate shrink-0">P:{Number(stats.total).toLocaleString()} · L:{Number(stats.totalLista).toLocaleString()}</span>
                            )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {stats.sinElectores && <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-800 text-[9px] font-black uppercase" title="Todas sus manzanas tienen 0 electores: no instala (0 casillas)">Sin electores · no instala</span>}
                            {stats.variacion && <AlertTriangle className="w-4 h-4 text-red-500" title="Variación Padrón/Lista" />}
                            <button onClick={(e) => { e.stopPropagation(); confirmarBorrado(`Vas a borrar la casilla ${String(c.tipo)} de la sección ${f4(c.sede?.seccion)}${!isEspecial ? ` con sus ${1 + (c.alimentadoras || []).length} manzana(s)` : ''}. Afecta a todo tu equipo.`, () => { if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current); isLocalActionActive.current = true; setCasillasGlobales(prev => prev.filter(x => x.uid !== c.uid)); }); }} title={`Borrar ${String(c.tipo)}`} className="text-slate-400 hover:text-red-500 transition-all p-1 rounded-md hover:bg-red-50 text-left"><X className="w-4 h-4 text-left" /></button>
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                    </div>

                    {isExpanded && (
                    <div className="p-3 space-y-2.5 flex-1 text-left">
                      <div className="flex justify-between items-center border-b border-slate-100 pb-2 text-left">
                          <span className="text-[9px] font-black text-slate-400 uppercase text-left tracking-widest">Padrón / Lista</span>
                          <div className="text-right">
                              <span className="text-lg font-black tracking-tight text-pink-600 text-left mr-2">P:{Number(stats.total).toLocaleString()}</span>
                              <span className="text-sm font-bold text-slate-500 text-left">L:{Number(stats.totalLista).toLocaleString()}</span>
                          </div>
                      </div>

                      {isEspecial ? (
                          <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border-2 border-slate-200 text-slate-600">
                              <Star className="w-5 h-5 shrink-0 text-slate-400" />
                              <p className="text-[10px] font-black uppercase">Casilla Especial sin recuento de manzanas.</p>
                          </div>
                      ) : (
                          <>
                              {stats.localidadesInvolucradasArray && stats.localidadesInvolucradasArray.length > 0 && (
                                <div className="text-left">
                                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1.5 text-left">Localidades del Polígono ({stats.localidadesInvolucradasArray.length})</p>
                                  <div className="flex flex-wrap gap-1.5 text-left">
                                    {stats.localidadesInvolucradasArray.map((loc, i) => (
                                      <span key={i} className="bg-violet-50 border-2 border-violet-200 text-violet-700 px-2 py-1 rounded-lg text-[10px] font-black shadow-sm">{loc}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              <div className="text-left">
                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1.5 text-left">Manzanas del Polígono ({[c.sede, ...(c.alimentadoras || [])].filter(Boolean).length})</p>
                                <div className="flex flex-col gap-1.5 text-left">
                                  <div className="flex items-center justify-between bg-beige-100 border-2 border-beige-300 rounded-lg px-2 py-1.5 text-left text-[10px] font-black shadow-sm">
                                      <span className="flex items-center gap-1.5 min-w-0 text-left">
                                          <span className="bg-pink-600 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded shrink-0">Sede</span>
                                          <span className="text-slate-700 truncate" title={nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad}>Mz {f4(c.sede?.manzana)} <span className="text-pink-400 font-bold">· Loc {f4(c.sede?.localidad)}{(nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad) ? ` - ${nombreLocalidad(c.sede?.municipio, c.sede?.localidad) || c.sede?.nombreLocalidad}` : ''}</span></span>
                                      </span>
                                      <span className="text-pink-600 font-bold shrink-0 ml-2">{c.sede?.faltante && <span className="mr-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[8px] font-black uppercase">No viene en el padrón</span>}P:{String(c.sede?.padron)} / L:{String(c.sede?.lista)}</span>
                                  </div>
                                  {(c.alimentadoras || []).length > 0 && (
                                    <div className="flex flex-col gap-1.5 max-h-28 overflow-y-auto custom-scrollbar text-left">
                                        {c.alimentadoras.map((a, i) => {
                                            const nombreLoc = nombreLocalidad(a.municipio, a.localidad) || a.nombreLocalidad;
                                            return (
                                            <div key={i} className="flex items-center justify-between bg-white border-2 border-slate-200 rounded-lg px-2 py-1.5 hover:bg-slate-50 transition-colors text-left text-[10px] font-black text-slate-700 shadow-sm">
                                                <span className="truncate" title={nombreLoc}>Mz {f4(a.manzana)} <span className="text-slate-400 font-bold ml-1">· Sec {f4(a.seccion)} · Loc {f4(a.localidad)}{nombreLoc ? ` - ${nombreLoc}` : ''}</span></span>
                                                <div className="flex gap-2 items-center shrink-0 ml-2">
                                                    {a.faltante && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[8px] font-black uppercase">No viene en el padrón</span>}
                                                    <span className="text-slate-500 font-bold">P:{a.padron} / L:{a.lista}</span>
                                                    <button onClick={() => confirmarBorrado(`Vas a quitar la manzana ${f4(a.manzana)} (sección ${f4(a.seccion)}, localidad ${f4(a.localidad)}) de la casilla ${String(c.tipo)}. Su padrón dejará de contar en esa casilla.`, () => desvincularManzana(c.uid, a.id), 'Sí, quitar')} title={`Quitar manzana ${f4(a.manzana)}`} className="text-slate-300 hover:text-red-500 transition-colors bg-white p-1 rounded-md shadow-sm border border-slate-200 hover:border-red-200"><MinusCircle className="w-3.5 h-3.5" /></button>
                                                </div>
                                            </div>
                                            );
                                        })}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {(stats.totalMesasPadron > 1 || stats.totalMesasLista > 1 || stats.variacion) && (
                              <div className={`rounded-xl p-2.5 border-2 relative shadow-sm text-left ${stats.variacion ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
                                  <div className="flex justify-between items-center mb-1.5 text-left">
                                      <span className={`text-[9px] font-black uppercase tracking-widest text-left ${stats.variacion ? 'text-red-600' : 'text-slate-500'}`}>Distribución de Mesas</span>
                                      {stats.variacion ? (
                                          <div className="flex gap-1.5">
                                              <span className="bg-beige-200 border border-beige-300 text-oxford-700 px-2 py-0.5 rounded-md shadow-sm text-sm font-black leading-none text-left">P: {Number(stats.totalMesasPadron)}</span>
                                              <span className="bg-slate-200 border border-slate-300 text-slate-800 px-2 py-0.5 rounded-md shadow-sm text-sm font-black leading-none text-left">L: {Number(stats.totalMesasLista)}</span>
                                          </div>
                                      ) : (
                                          <span className="bg-slate-200 border border-slate-300 text-slate-800 px-2 py-0.5 rounded-md shadow-sm text-sm font-black leading-none text-left">{Number(stats.totalMesasPadron)} mesa{stats.totalMesasPadron === 1 ? '' : 's'}</span>
                                      )}
                                  </div>
                                  {stats.variacion ? (
                                      <div className="flex flex-col gap-1">
                                          <div className="flex flex-wrap gap-1 text-left">
                                              {stats.distPadron.map((item, i) => {
                                                  const isNoInstala = item.nombre === 'NO INSTALA';
                                                  return (
                                                      <div key={`dp-${i}`} className={`border-2 rounded-md px-1.5 py-0.5 shadow-sm text-[9px] font-black flex items-center gap-1 ${isNoInstala ? 'bg-amber-50 border-amber-300 text-amber-800 font-bold' : 'bg-white border-beige-300 text-slate-700'}`}>
                                                          <span className={`${isNoInstala ? 'text-amber-600' : 'text-pink-600'} mr-0.5`}>P:</span>
                                                          {item.nombre} {(!isNoInstala) && `(${item.valor})`}
                                                          {isNoInstala && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                                                      </div>
                                                  );
                                              })}
                                          </div>
                                          <div className="flex flex-wrap gap-1 text-left">
                                              {stats.distLista.map((item, i) => {
                                                  const isNoInstala = item.nombre === 'NO INSTALA';
                                                  return (
                                                      <div key={`dl-${i}`} className={`border-2 rounded-md px-1.5 py-0.5 shadow-sm text-[9px] font-black flex items-center gap-1 ${isNoInstala ? 'bg-amber-50 border-amber-300 text-amber-800 font-bold' : 'bg-white border-slate-300 text-slate-700'}`}>
                                                          <span className={`${isNoInstala ? 'text-amber-600' : 'text-slate-500'} mr-0.5`}>L:</span>
                                                          {item.nombre} {(!isNoInstala) && `(${item.valor})`}
                                                          {isNoInstala && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                                                      </div>
                                                  );
                                              })}
                                          </div>
                                      </div>
                                  ) : (
                                      <div className="flex flex-wrap gap-1 text-left">
                                          {stats.distPadron.map((item, i) => {
                                              const isNoInstala = item.nombre === 'NO INSTALA';
                                              const listaItem = stats.distLista[i];
                                              return (
                                                  <div key={`d-${i}`} className={`border-2 rounded-md px-1.5 py-0.5 shadow-sm text-[9px] font-black flex items-center gap-1 ${isNoInstala ? 'bg-amber-50 border-amber-300 text-amber-800 font-bold' : 'bg-white border-slate-300 text-slate-700'}`}>
                                                      {item.nombre}
                                                      {!isNoInstala && <span className="text-slate-400 font-bold not-italic">P:{item.valor} · L:{listaItem?.valor ?? item.valor}</span>}
                                                      {isNoInstala && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                                                  </div>
                                              );
                                          })}
                                      </div>
                                  )}
                              </div>
                              )}
                          </>
                      )}
                    </div>
                    )}
                  </div>
                );
            })
          )}
        </div>
        )}

        {extraordinariasTab === 'basica' && (
        <div className="flex flex-col gap-2 pb-24 text-left">
          {basicaSedeCandidatas.length === 0 ? (
            <div className="h-[50vh] border-4 border-dashed border-slate-300 rounded-[3rem] flex flex-col items-center justify-center opacity-50 text-center p-8 text-slate-500 text-left bg-white shadow-sm text-lg font-bold">Ninguna sección necesita definir sede de básica todavía.</div>
          ) : (() => {
              const filtradas = basicaSedeCandidatas.filter(s => !busquedaBasicaSede.trim() || f4(s.seccion).includes(busquedaBasicaSede.trim()));
              const pendientes = filtradas.filter(s => !basicaSedePorSeccion[s.seccion]);
              const confirmadas = filtradas.filter(s => !!basicaSedePorSeccion[s.seccion]);
              const visibles = ocultarBasicaConfirmadas ? pendientes : filtradas;
              return (
                <>
                  {pendientes.length === 0 && confirmadas.length > 0 && (
                    <div className="p-5 bg-emerald-50 border-2 border-emerald-200 rounded-2xl text-emerald-700 font-black text-sm flex items-center gap-2 mb-1">
                      <CheckCircle2 className="w-5 h-5" /> Todas las secciones tienen su sede de básica confirmada.
                    </div>
                  )}
                  {visibles.map(s => {
                    const confirmada = !!basicaSedePorSeccion[s.seccion];
                    // El <select> nunca escribe directo: solo "arma" una selección en borrador.
                    // Así se puede confirmar explícitamente incluso la manzana que ya aparecía
                    // por default (que si no, nunca dispara onChange por no cambiar de valor).
                    const claveMostrada = seleccionBasicaTemp[s.seccion] ?? basicaSedePorSeccion[s.seccion] ?? claveManzana(s.manzanas[0]);
                    const hayCambioPendiente = claveMostrada !== basicaSedePorSeccion[s.seccion];
                    return (
                      <div key={s.seccion} className={`bg-white border-2 rounded-xl shadow-sm text-left overflow-hidden ${confirmada && !hayCambioPendiente ? 'border-slate-200' : 'border-amber-300'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                        <div onClick={() => setBasicaExpandida(prev => { const n = new Set(prev); n.has(s.seccion) ? n.delete(s.seccion) : n.add(s.seccion); return n; })} title="Ver las manzanas de esta básica con su padrón" className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer select-none">
                          {basicaExpandida.has(s.seccion) ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                          {confirmada && !hayCambioPendiente ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />}
                          <p className="text-xs font-black uppercase text-slate-700 tracking-widest shrink-0">SEC. {f4(s.seccion)}</p>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0">{s.manzanas.length} mz · P {s.manzanas.reduce((t, m) => t + (parseInt(m.padron) || 0), 0).toLocaleString('es-MX')}{s.manzanas.some(m => (parseInt(m.padron) || 0) === 0) ? ` · ${s.manzanas.filter(m => (parseInt(m.padron) || 0) === 0).length} en 0` : ''}</span>
                          {!confirmada && !hayCambioPendiente && <span className="text-[9px] font-bold text-amber-600 uppercase truncate">Sin confirmar · usando Mz {f4(s.manzanas[0]?.manzana)} por default</span>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select value={claveMostrada} onChange={e => setSeleccionBasicaTemp(prev => ({ ...prev, [s.seccion]: e.target.value }))} className="text-xs font-bold border-2 border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-pink-500 bg-slate-50 text-slate-700 max-w-[280px]">
                            {s.manzanas.map((m, i) => {
                              const clave = claveManzana(m);
                              const nombreLoc = nombreLocalidad(m.municipio, m.localidad) || m.nombreLocalidad;
                              return <option key={i} value={clave}>Mz {f4(m.manzana)} · Loc {f4(m.localidad)}{nombreLoc ? ` - ${nombreLoc}` : ''} · P {parseInt(m.padron) || 0}</option>;
                            })}
                          </select>
                          {hayCambioPendiente ? (
                            <button onClick={() => { setBasicaSedePorSeccion(prev => ({ ...prev, [s.seccion]: claveMostrada })); setSeleccionBasicaTemp(prev => { const n = { ...prev }; delete n[s.seccion]; return n; }); }}
                              className="bg-pink-600 hover:bg-pink-700 text-white text-[10px] font-black uppercase px-3 py-1.5 rounded-lg shadow-sm active:scale-95 transition-all">Confirmar</button>
                          ) : (
                            <span className="text-[9px] font-black uppercase text-emerald-600 px-2">Confirmada</span>
                          )}
                        </div>
                      </div>
                      {basicaExpandida.has(s.seccion) && (
                        <div className="border-t-2 border-slate-100 px-4 py-3 bg-slate-50">
                          <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-2">Manzanas de la básica ({s.manzanas.length})</p>
                          <div className="overflow-x-auto rounded-xl border-2 border-slate-200 bg-white">
                            <table className="w-full text-xs">
                              <thead className="bg-slate-100 text-slate-600"><tr>
                                {['Localidad', 'Manzana', 'Padrón', 'Lista', ''].map((h, i) => <th key={i} className={`px-3 py-1.5 font-black uppercase text-[10px] ${i >= 2 && i <= 3 ? 'text-right' : 'text-left'}`}>{h}</th>)}
                              </tr></thead>
                              <tbody>
                                {s.manzanas.map((m, i) => {
                                  const enCero = (parseInt(m.padron) || 0) === 0;
                                  const esSede = claveManzana(m) === (basicaSedePorSeccion[s.seccion] ?? claveManzana(s.manzanas[0]));
                                  const nombreLoc = nombreLocalidad(m.municipio, m.localidad) || m.nombreLocalidad;
                                  return (
                                    <tr key={i} className={`border-t border-slate-100 ${enCero ? 'bg-amber-50/60' : ''}`}>
                                      <td className="px-3 py-1.5 font-bold text-slate-600">{f4(m.localidad)}{nombreLoc ? ` · ${nombreLoc}` : ''}</td>
                                      <td className="px-3 py-1.5 font-black text-slate-800">{f4(m.manzana)}</td>
                                      <td className={`px-3 py-1.5 text-right font-black ${enCero ? 'text-amber-800' : 'text-slate-800'}`}>{(parseInt(m.padron) || 0).toLocaleString('es-MX')}</td>
                                      <td className="px-3 py-1.5 text-right font-bold text-slate-600">{(parseInt(m.lista) || 0).toLocaleString('es-MX')}</td>
                                      <td className="px-3 py-1.5">
                                        {esSede && <span className="px-2 py-0.5 rounded-md bg-slate-700 text-white text-[9px] font-black uppercase mr-1">Sede</span>}
                                        {enCero && <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-800 text-[9px] font-black uppercase">0 electores</span>}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                      </div>
                    );
                  })}
                </>
              );
            })()}
        </div>
        )}

        {extraordinariasTab === 'ceros' && (
        <div className="flex flex-col gap-3 pb-24 text-left">
          {(() => {
            const visibles = manzanasEnCero.secciones
              .filter(sec => !busquedaCeros.trim() || f4(sec.seccion).includes(busquedaCeros.trim()))
              .filter(sec => filtroCeros === 'todas' || (filtroCeros === 'conExtra' ? sec.conExtra : !sec.conExtra));
            if (manzanasEnCero.total === 0) return <div className="p-8 text-center text-sm font-bold text-slate-400 bg-white border-2 border-dashed border-slate-300 rounded-2xl">El padrón cargado no tiene manzanas con 0 electores.</div>;
            if (visibles.length === 0) return <div className="p-6 text-center text-sm font-bold text-slate-400 bg-white border-2 border-dashed border-slate-200 rounded-2xl">No hay secciones con ese filtro.</div>;
            const cortesRepo = [...new Set(manzanasDelRepositorio.map(m => m.cortRepositorio).filter(Boolean))];
            return [manzanasDelRepositorio.length > 0 && (
              <div key="aviso-repo" className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-5 py-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-amber-800">Este padrón no trae manzanas en 0. Se agregaron {manzanasDelRepositorio.length} del repositorio del distrito{cortesRepo.length ? ` (vinieron en 0 en el corte ${cortesRepo.join(', ')})` : ''}, para que tu armado no las pierda. Aparecen marcadas como “del repositorio”.</p>
              </div>
            ), ...visibles.map(sec => (
              <div key={sec.seccion} className="bg-white border-2 border-slate-200 rounded-2xl overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 border-b-2 border-slate-100">
                  <p className="text-sm font-black uppercase text-slate-700 tracking-widest">SEC. {f4(sec.seccion)}</p>
                  <span className="text-[10px] font-bold text-slate-500">{sec.total} manzana(s) en 0 · {sec.conExtra ? 'sección con extraordinaria' : 'sección sin extraordinaria'}</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {sec.localidades.map(l => (
                    <div key={l.localidad} className="px-4 py-2.5 flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-700">Loc {f4(l.localidad)}{(nombreLocalidad(l.municipio, l.localidad) || l.nombre) ? ` · ${nombreLocalidad(l.municipio, l.localidad) || l.nombre}` : ''}
                          {l.sinElectores && <span className="ml-2 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-800 text-[9px] font-black uppercase">Localidad sin electores</span>}
                        </p>
                        <button onClick={() => abrirEnMesaDeArmado(sec.seccion, l.localidad)} title="Abre esta sección y localidad en la Mesa de Armado (izquierda) para asignar sus manzanas" className="text-[10px] font-black uppercase text-pink-600 hover:text-pink-700 flex items-center gap-1">Abrir en la Mesa <ArrowRight className="w-3.5 h-3.5" /></button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {l.manzanas.map(({ m, asignacion }) => (
                          <span key={m.id} className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${asignacion ? 'bg-beige-100 border-beige-300 text-slate-800' : 'bg-white border-dashed border-amber-300 text-slate-600'}`}>
                            Mz {f4(m.manzana)} · {asignacion ? (asignacion.rol === 'sede' ? `sede de ${asignacion.tipo}` : `en ${asignacion.tipo}`) : 'en básica'}{m.delRepositorio ? ' · del repositorio' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))];
          })()}
        </div>
        )}
      </div>
    </>
  );

  const renderHeader = () => (
    <header className="bg-white text-oxford-700 px-6 py-4 flex justify-between items-center shrink-0 pointer-events-auto z-50 border-b border-slate-200">
      <div className="flex items-center gap-4">
        <div className="bg-pink-600 text-white p-1.5 rounded-lg shadow-md pointer-events-none"><Monitor className="w-4 h-4" /></div>
        <h1 className="text-sm font-black tracking-tight uppercase leading-none pointer-events-none text-oxford-700">D{distritoInfo.numero} | {view === 'extraordinary' ? 'EXTRAORDINARIAS' : view === 'equipamiento' ? 'EQUIPAMIENTO' : 'PROYECCIÓN DE CASILLAS'}</h1>
        <div className="flex items-center gap-2 px-3 py-1 bg-white/70 rounded-full border border-oxford-200 ml-4 pointer-events-none">
           {!isCloudEnabled ? ( <><CloudOff className="w-3 h-3 text-oxford-500" /><span className="text-[8px] font-black uppercase text-oxford-500">Modo Local</span></> ) : syncStatus === 'saving' ? ( <><RefreshCw className="w-3 h-3 text-pink-600 animate-spin" /><span className="text-[8px] font-black uppercase text-oxford-500">Sincronizando...</span></> ) : syncStatus === 'error' ? ( <><AlertTriangle className="w-3 h-3 text-red-500" title="No se pudo guardar en la nube — revisa tu conexión o el tamaño del distrito" /><span className="text-[8px] font-black uppercase text-red-600">Error al guardar</span></> ) : ( <><Cloud className="w-3 h-3 text-emerald-600" /><span className="text-[8px] font-black uppercase text-oxford-500">Nube OK</span></> )}
        </div>
      </div>
    </header>
  );

  if (view === 'welcome') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 text-slate-900 p-6 text-center relative overflow-hidden">
        <div className="max-w-5xl w-full grid grid-cols-1 md:grid-cols-2 gap-8 z-10">
            <div className="bg-oxford-600 p-10 rounded-[3rem] shadow-xl border border-pink-400/40 relative overflow-hidden flex flex-col justify-center text-center">
              <Cloud className="w-16 h-16 mx-auto mb-6 text-white relative" />
              <h2 className="text-3xl font-black mb-2 tracking-tight uppercase leading-none text-white relative">Proyector Cloud</h2>
              <p className="text-beige-200 text-[10px] mb-8 uppercase tracking-[0.3em] font-bold relative">v18.0 | Panel de Control</p>

              <div className="space-y-4 relative">
                  <p className="text-xs font-bold text-pink-100 uppercase tracking-widest text-left">Crear o Entrar a Distrito</p>
                  <input type="text" inputMode="numeric" placeholder="Número de Distrito (01 al 40)" className="w-full bg-pink-700/50 border border-beige-400/40 rounded-2xl px-5 py-4 text-sm font-bold focus:ring-2 focus:ring-beige-300 outline-none text-center text-white placeholder:text-pink-300" value={distritoInfo.numero} onChange={e => {
                      let v = e.target.value.replace(/\D/g, '').slice(0, 2);
                      setDistritoInfo({...distritoInfo, numero: v});
                  }}/>
                  <p className="text-[10px] text-pink-200">Siempre se pide cargar el padrón de nuevo; tu diseño, ubicación y equipamiento ya guardados se re-vinculan solos.</p>
                  {errorMessage && <p className="text-[10px] text-white bg-red-500/80 rounded-xl px-3 py-2 font-bold text-left">{errorMessage}</p>}
                  <button onClick={() => {
                      const numStr = normalizarDistrito(distritoInfo.numero);
                      if (!numStr) { setErrorMessage('Escribe un número de distrito válido, del 01 al 40.'); return; }
                      setErrorMessage(null);
                      setDistritoInfo({ numero: numStr, estado: "MÉXICO" });
                      localStorage.setItem('proyector_last_district', JSON.stringify({ numero: numStr, estado: "MÉXICO" }));
                      setPadronCargado([]);
                      setView('upload');
                  }} className="w-full bg-pink-600 hover:bg-pink-700 text-white font-black py-4 rounded-2xl active:scale-95 uppercase tracking-widest text-xs shadow-sm transition-all">Validar Distrito <ArrowRight className="w-4 h-4 inline ml-1" /></button>
              </div>
            </div>

            <div className="bg-white/80 p-8 rounded-[3rem] shadow-xl border border-slate-200 flex flex-col text-left h-[500px]">
               <h3 className="text-xl font-black mb-6 text-oxford-800 flex items-center gap-2"><Database className="w-5 h-5 text-pink-500"/> Directorio de Proyectos</h3>
               
               <div className="flex-1 overflow-y-auto pr-2 space-y-8 custom-scrollbar">
                  <div>
                    <h4 className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2 border-b border-slate-200 pb-2"><Cloud className="w-4 h-4 text-beige-600"/> Respaldos en la Nube</h4>
                    {dashboardData.loading ? <p className="text-sm text-slate-400 flex items-center gap-2"><RefreshCw className="w-4 h-4 animate-spin"/> Buscando...</p> : 
                     dashboardData.cloud.length === 0 ? <p className="text-sm text-slate-400">No hay distritos guardados en la nube.</p> :
                     <div className="flex flex-wrap gap-2">
                        {dashboardData.cloud.map(d => (
                            <div key={`cloud-${d}`} className="flex shadow-sm rounded-xl overflow-hidden border border-beige-300">
                                <button onClick={() => loadDistrictFromDashboard(d, 'extraordinary')} className="bg-beige-100 hover:bg-beige-200 text-oxford-700 px-4 py-2 text-sm font-black transition-all flex items-center gap-2">
                                    D{f4(d)} <ArrowRight className="w-4 h-4 opacity-50"/>
                                </button>
                                <button onClick={() => loadDistrictFromDashboard(d, 'final')} title="Ir directo a Proyección" className="bg-beige-100 hover:bg-oxford-600 hover:text-white text-oxford-700 px-3 py-2 text-sm font-black transition-all border-l border-beige-300 flex items-center justify-center">
                                    <ChevronRight className="w-4 h-4"/>
                                </button>
                            </div>
                        ))}
                     </div>
                    }
                  </div>

               </div>
            </div>
        </div>
        <div className="mt-6 z-10 flex flex-wrap gap-3 justify-center">
            <button onClick={exportarPlantillaPadron} className="flex items-center gap-2 bg-white hover:bg-beige-100 text-oxford-700 border-2 border-beige-300 px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-widest shadow-sm transition-all active:scale-95"><FileDown className="w-4 h-4" /> Descargar Plantilla para Padrón</button>
            <a href="./src/data/Guia_Rapida_Proyector_Cloud.pdf" download="Guia_Rapida_Proyector_Cloud.pdf" className="flex items-center gap-2 bg-white hover:bg-beige-100 text-oxford-700 border-2 border-beige-300 px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-widest shadow-sm transition-all active:scale-95"><FileText className="w-4 h-4" /> Descargar Guía Rápida</a>
        </div>
        <div className="mt-8 flex justify-center">
            <div className="relative overflow-hidden bg-oxford-600 text-white px-6 py-3 rounded-2xl shadow-md text-center border-b-2 border-beige-400">
                <p className="text-sm font-black tracking-tight">El INE, contigo siempre</p>
                <p className="text-[10px] font-bold uppercase tracking-widest text-beige-200 mt-0.5">Proceso Electoral Federal 2026-2027</p>
            </div>
        </div>
      </div>
    );
  }

  if (view === 'upload') {
    const resultadoComparacionJSX = comparacionAnterior && (
        <div className="p-5 bg-white rounded-3xl border-2 border-beige-300 text-left animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-black text-oxford-700 uppercase tracking-widest">Resultado de la Comparación</p>
                <button onClick={() => setComparacionAnterior(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <ul className="text-[11px] font-bold text-slate-600 space-y-1.5">
                <li>Secciones: <span className="text-emerald-600">{comparacionAnterior.seccionesNuevas.length} nuevas</span> · <span className="text-red-600">{comparacionAnterior.seccionesDesaparecidas.length} desaparecieron</span></li>
                <li>Localidades: <span className="text-emerald-600">{comparacionAnterior.localidadesNuevas.length} nuevas</span> · <span className="text-red-600">{comparacionAnterior.localidadesDesaparecidas.length} desaparecieron</span></li>
                <li>Manzanas: <span className="text-emerald-600">{comparacionAnterior.manzanasNuevas.length} nuevas</span> · <span className="text-red-600">{comparacionAnterior.manzanasDesaparecidas.length} desaparecieron</span> · <span className="text-amber-600">{comparacionAnterior.manzanasCambiadas.length} cambiaron padrón/lista</span></li>
            </ul>
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
                <div className="text-center">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Padrón Electoral</p>
                    <p className="text-sm font-black text-slate-800">{comparacionAnterior.totalesDistrito.padronAnterior.toLocaleString()} → {comparacionAnterior.totalesDistrito.padronActual.toLocaleString()}</p>
                    <p className={`text-xs font-black ${comparacionAnterior.totalesDistrito.deltaPadron > 0 ? 'text-emerald-600' : comparacionAnterior.totalesDistrito.deltaPadron < 0 ? 'text-red-600' : 'text-slate-400'}`}>{comparacionAnterior.totalesDistrito.deltaPadron > 0 ? '+' : ''}{comparacionAnterior.totalesDistrito.deltaPadron.toLocaleString()}</p>
                </div>
                <div className="text-center">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Lista Nominal</p>
                    <p className="text-sm font-black text-slate-800">{comparacionAnterior.totalesDistrito.listaAnterior.toLocaleString()} → {comparacionAnterior.totalesDistrito.listaActual.toLocaleString()}</p>
                    <p className={`text-xs font-black ${comparacionAnterior.totalesDistrito.deltaLista > 0 ? 'text-emerald-600' : comparacionAnterior.totalesDistrito.deltaLista < 0 ? 'text-red-600' : 'text-slate-400'}`}>{comparacionAnterior.totalesDistrito.deltaLista > 0 ? '+' : ''}{comparacionAnterior.totalesDistrito.deltaLista.toLocaleString()}</p>
                </div>
            </div>
            <button onClick={exportarReporteComparacionPadron} className="mt-4 w-full bg-pink-600 hover:bg-pink-700 text-white font-black py-3 rounded-xl text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 shadow-md"><FileDown className="w-4 h-4" /> Descargar Reporte Excel</button>
        </div>
    );

    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 text-slate-900 p-6 text-center">
        <div className="max-w-md w-full bg-oxford-600 p-10 rounded-[3rem] shadow-2xl border border-pink-400/40 relative overflow-hidden text-center">
          <button onClick={() => setView('welcome')} className="absolute top-6 left-6 text-pink-200 hover:text-white"><RotateCcw className="w-4 h-4" /></button>
          <Database className="w-12 h-12 mx-auto mb-4 text-white" />
          <h2 className="text-2xl font-black mb-1 uppercase tracking-tight text-white leading-tight">Carga de Padrón</h2>
          <p className="text-pink-200 text-xs mb-8 uppercase tracking-[0.2em] font-bold">Distrito {f4(distritoInfo.numero)}</p>
          {errorMessage && ( <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-left animate-in fade-in slide-in-from-top-1"><ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" /><p className="text-xs font-bold text-red-700 leading-tight">{errorMessage}</p></div> )}

          {rawElectoralData.length === 0 ? (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center p-12 relative border-2 border-dashed border-pink-300/70 rounded-3xl hover:bg-pink-400/15 cursor-pointer transition-all bg-white/5 shadow-sm">
                <FileSpreadsheet className="w-10 h-10 text-white mb-4" />
                <span className="text-xs font-black uppercase tracking-widest text-pink-100">Seleccionar Padrón (.xlsx)</span>
                <input type="file" className="hidden" accept=".xlsx, .xls, .csv" onChange={handleFileUpload} />
              </label>

              <div className="pt-4 mt-2 border-t border-pink-400/50 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-beige-400 rounded-2xl transition-all text-pink-100 hover:bg-pink-700/50 cursor-pointer">
                          {archivosComparacionLibre.anterior ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ArrowRightLeft className="w-4 h-4 shrink-0" />}
                          <span className="text-[10px] font-black uppercase tracking-widest truncate">{archivosComparacionLibre.anterior ? archivosComparacionLibre.anterior.name : 'Padrón Anterior'}</span>
                          <input type="file" className="hidden" accept=".xlsx, .xls, .csv" onChange={e => handleArchivoComparacionLibre('anterior', e)} />
                      </label>
                      <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-beige-400 rounded-2xl transition-all text-pink-100 hover:bg-pink-700/50 cursor-pointer">
                          {archivosComparacionLibre.actual ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ArrowRightLeft className="w-4 h-4 shrink-0" />}
                          <span className="text-[10px] font-black uppercase tracking-widest truncate">{archivosComparacionLibre.actual ? archivosComparacionLibre.actual.name : 'Padrón Actual'}</span>
                          <input type="file" className="hidden" accept=".xlsx, .xls, .csv" onChange={e => handleArchivoComparacionLibre('actual', e)} />
                      </label>
                  </div>
                  {archivosComparacionLibre.anterior && archivosComparacionLibre.actual && (
                      <button onClick={ejecutarComparacionLibre} disabled={comparandoPadron} className={`w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-beige-400 rounded-2xl transition-all text-pink-100 ${comparandoPadron ? 'opacity-60' : 'hover:bg-pink-700/50 cursor-pointer'}`}>
                          {comparandoPadron ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                          <span className="text-[10px] font-black uppercase tracking-widest">{comparandoPadron ? 'Comparando...' : 'Comparar'}</span>
                      </button>
                  )}
              </div>

              {resultadoComparacionJSX}
            </div>
          ) : (
            <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 mt-4">
               <div className="p-6 bg-white border border-beige-300 rounded-3xl flex flex-col items-center shadow-sm">
                   <CheckCircle2 className="w-12 h-12 text-beige-600 mb-2" />
                   <h3 className="text-xl font-black text-oxford-700 uppercase tracking-tight">Padrón Cargado</h3>
                   <p className="text-xs text-pink-600 font-bold uppercase tracking-widest mt-1">
                       {rawElectoralData.length.toLocaleString()} Registros procesados
                   </p>
                   {!hayManzanas && (
                       <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1 font-bold uppercase tracking-widest mt-3 text-center">
                           Sin datos de manzana · Extraordinarias y QGIS no aplican
                       </p>
                   )}
               </div>
               <p className="text-xs text-pink-100 font-bold uppercase tracking-widest pt-2">¿A dónde deseas ir?</p>
               <div className="flex gap-2 w-full mt-2">
                   <button onClick={() => setView('extraordinary')} className="w-full bg-white hover:bg-beige-100 text-oxford-700 font-black py-4 rounded-2xl shadow-md uppercase tracking-widest text-xs transition-all">
                       Extraordinarias <ArrowRight className="w-4 h-4 inline ml-1" />
                   </button>
                   <button onClick={() => setView('final')} className="w-full bg-oxford-500 hover:bg-oxford-600 text-white font-black py-4 rounded-2xl shadow-md uppercase tracking-widest text-xs transition-all">
                       Proyección <ChevronRight className="w-4 h-4 inline ml-1" />
                   </button>
               </div>

               <div className="pt-4 mt-2 border-t border-pink-400/50">
                   <label className={`flex items-center justify-center gap-2 p-3 border-2 border-dashed border-beige-400 rounded-2xl transition-all text-pink-100 ${comparandoPadron ? 'opacity-60' : 'hover:bg-pink-700/50 cursor-pointer'}`}>
                       {comparandoPadron ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                       <span className="text-[10px] font-black uppercase tracking-widest">{comparandoPadron ? 'Comparando...' : 'Comparar con Corte Anterior'}</span>
                       <input type="file" className="hidden" accept=".xlsx, .xls, .csv" onChange={handleCompararPadronAnterior} disabled={comparandoPadron} />
                   </label>
               </div>

               {resultadoComparacionJSX}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col overflow-hidden text-left">
      {renderHeader()}
      
      <div className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap justify-between items-center gap-y-2 shadow-sm z-40 relative">
        <div className="flex items-center gap-3">
           <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              {NAV_SECCIONES.map(sec => {
                  const Icon = sec.icon;
                  const isActive = view === sec.key;
                  return (
                      <button key={sec.key} onClick={(e) => { e.stopPropagation(); setView(sec.key); }} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all cursor-pointer ${isActive ? 'bg-violet-600 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-white'}`}>
                          <Icon className="w-3.5 h-3.5" /> {sec.label}
                      </button>
                  );
              })}
           </div>
           <button onClick={() => setView('upload')} title="Comparar el padrón cargado contra un corte anterior" className="flex items-center gap-2 bg-white hover:bg-beige-100 text-oxford-700 border border-beige-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all shadow-sm"><ArrowRightLeft className="w-3 h-3" /> Comparar Padrón</button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {view === 'extraordinary' ? (
            <div className="flex gap-2 mr-1 border-r border-slate-200 pr-4">
               <button onClick={(e) => {
                  e.stopPropagation();
                  const currentRefs = casillasGlobales.map(c => {
                    if (String(c.tipo).startsWith('S')) return { tipo: c.tipo, uid: c.uid, sedeRef: { s: c.sede.seccion } };
                    return { tipo: c.tipo, uid: c.uid, sedeRef: { s: c.sede.seccion, l: c.sede.localidad, m: c.sede.manzana }, alimentadorasRefs: (c.alimentadoras || []).map(a => ({ s: a.seccion, l: a.localidad, m: a.manzana })) };
                  });
                  const data = {distrito: distritoInfo, casillas: currentRefs, basicaSedePorSeccion};
                  const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
                  downloadBlob(blob, `BACKUP_D${distritoInfo.numero}.json`);
               }} title="Respaldar JSON" className="flex items-center gap-2 bg-beige-100 hover:bg-beige-200 text-oxford-700 px-4 py-2 rounded-lg text-[10px] font-black uppercase transition-all shadow-sm cursor-pointer border border-beige-300"><History className="w-3 h-3" /> Respaldo</button>
               <label className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-all shadow-sm border border-slate-200"><FileUp className="w-3 h-3" /> Cargar <input type="file" className="hidden" accept=".json" onChange={cargarRespaldoJSON} /></label>
               <button onClick={(e) => { e.stopPropagation(); setModalGuardarVersion({ isOpen: true, nombre: '', corte: fechaCorte || '', guardando: false }); }} title="Guardar una versión de este armado para compararla después (junio vs julio vs agosto…) en Resumen Distrital" className="flex items-center gap-2 bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-[10px] font-black uppercase transition-all shadow-sm cursor-pointer"><Bookmark className="w-3 h-3" /> Guardar versión{versionesExtra.length > 0 ? ` (${versionesExtra.length})` : ''}</button>
            </div>
          ) : null}

          {/* Reiniciar el armado: bloqueado por defecto; el primer clic lo desbloquea (15 s) y el segundo pide confirmación. */}
          <button onClick={(e) => { e.stopPropagation(); if (reinicioDesbloqueado) reiniciarArmadoDistrito(); else setReinicioDesbloqueado(true); }}
              title={reinicioDesbloqueado ? 'Desbloqueado: vuelve a presionar para reiniciar el armado del distrito' : 'Bloqueado: presiona para desbloquear el reinicio del armado (extraordinarias, especiales y sede de básicas)'}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase transition-all border cursor-pointer ml-1 ${reinicioDesbloqueado ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
              {reinicioDesbloqueado ? <><Unlock className="w-3.5 h-3.5" /> Reiniciar armado</> : <><Lock className="w-3.5 h-3.5" /> Reiniciar</>}
          </button>
          <button onClick={(e) => {
              e.stopPropagation();
              setModalConfig({
              isOpen: true,
              message: '¿Seguro que deseas salir? Te recomendamos exportar un respaldo primero.',
              onConfirm: () => { setPadronCargado([]); setRepoCeros({}); setCasillasGlobales([]); setDistritoInfo({ numero: "", estado: "MÉXICO" }); lastSavedJson.current = ""; setIsInitialLoadFinished(false); setView('welcome'); setReinicioDesbloqueado(false); }
          })}} title="Salir del distrito" className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase transition-all border cursor-pointer bg-white border-slate-200 text-slate-600 hover:bg-slate-50"><LogOut className="w-3.5 h-3.5" /> Salir</button>
        </div>
      </div>

      <main className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 text-left bg-slate-50">
        
        {/* --- VISTA: EQUIPAMIENTO LOGÍSTICO (MÓDULO INDEPENDIENTE) --- */}
        {view === 'equipamiento' && renderEquipamiento()}

        {/* --- VISTA: CIERRE (CONSOLIDADO FINAL) --- */}
        {view === 'final' && renderProyeccion()}

        {/* --- VISTA: MESA DE DISEÑO (EXTRAORDINARIAS) --- */}
        {view === 'extraordinary' && renderExtraordinarias()}
      </main>

      <style>{`.custom-scrollbar::-webkit-scrollbar { width: 4px; } .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }`}</style>

      {/* MODAL GUARDAR VERSIÓN DE EXTRAORDINARIAS */}
      {modalGuardarVersion.isOpen && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 text-left border-2 border-slate-200">
            <div className="flex items-center gap-3 mb-1">
              <div className="bg-pink-600 text-white p-2 rounded-xl shrink-0"><Bookmark className="w-5 h-5" /></div>
              <h3 className="text-xl font-black tracking-tight text-slate-900">Guardar versión del armado</h3>
            </div>
            <p className="text-xs font-bold text-slate-500 mb-5 ml-1">Se guarda una "foto" de tus extraordinarias tal como están ahora, para compararla después contra otro corte en Proyección → Resumen Distrital.</p>

            <div className="grid grid-cols-3 gap-2 mb-5">
              <div className="bg-white border-2 border-pink-300 rounded-xl p-3 text-center focus-within:ring-2 focus-within:ring-pink-500">
                <p className="text-[9px] font-black uppercase tracking-widest text-pink-600">Corte</p>
                <input type="text" maxLength={20} value={modalGuardarVersion.corte || ''} placeholder="DD/MM/AAAA" title="Fecha de corte del padrón con el que se armó esta versión" onChange={e => setModalGuardarVersion(prev => ({ ...prev, corte: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && !modalGuardarVersion.guardando) guardarVersionExtra(); }} className="w-full text-sm font-black text-slate-800 mt-0.5 text-center bg-transparent outline-none placeholder:text-slate-300" />
              </div>
              <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 text-center">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Extraordinarias</p>
                <p className="text-sm font-black text-slate-800 mt-0.5">{fotoExtraActual.extras.length}</p>
              </div>
              <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 text-center">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Casillas (P)</p>
                <p className="text-sm font-black text-slate-800 mt-0.5">{totalCasillasDistrito.exPadron}</p>
              </div>
            </div>

            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Nombre de la versión</label>
            <input type="text" autoFocus maxLength={60} className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={modalGuardarVersion.nombre} placeholder={nombreVersionSugerido()} onChange={e => setModalGuardarVersion(prev => ({ ...prev, nombre: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && !modalGuardarVersion.guardando) guardarVersionExtra(); }} />
            <p className="text-[10px] text-slate-400 mt-1 ml-1 mb-6">Si lo dejas vacío se usa "{nombreVersionSugerido()}". El corte puedes escribirlo o corregirlo en la casilla de arriba. Todo tu equipo del distrito verá esta versión. Las cifras se toman del padrón cargado ahora; para un corte que ya pasó usa "Agregar corte anterior" en Resumen Distrital.</p>

            {fotoExtraActual.extras.length === 0 && (
              <div className="mb-5 bg-amber-50 border-2 border-amber-300 rounded-xl px-4 py-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-amber-800">Todavía no hay extraordinarias armadas. Puedes guardar la versión vacía, pero normalmente conviene guardarla ya con el armado terminado.</p>
              </div>
            )}

            <div className="flex gap-3 justify-end">
              <button onClick={() => setModalGuardarVersion({ isOpen: false, nombre: '', guardando: false })} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cancelar</button>
              <button onClick={guardarVersionExtra} disabled={modalGuardarVersion.guardando} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-black rounded-xl transition-colors text-xs flex items-center gap-2 uppercase tracking-wider shadow-md">{modalGuardarVersion.guardando ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL AGREGAR CORTE ANTERIOR */}
      {modalCorteAnterior.isOpen && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-lg w-full mx-4 text-left border-2 border-slate-200 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center gap-3 mb-1">
              <div className="bg-oxford-500 text-white p-2 rounded-xl shrink-0"><History className="w-5 h-5" /></div>
              <h3 className="text-xl font-black tracking-tight text-slate-900">Agregar un corte anterior</h3>
            </div>
            <p className="text-xs font-bold text-slate-500 mb-5 ml-1">Calcula la versión de un corte que ya pasó con el Excel de padrón de ese corte. No cambia nada de lo que tienes cargado ahora.</p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Corte *</label>
                <input type="text" maxLength={20} placeholder="DD/MM/AAAA" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-3 py-2.5 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={modalCorteAnterior.corte} onChange={e => setModalCorteAnterior(prev => ({ ...prev, corte: e.target.value, error: '' }))} />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Nombre</label>
                <input type="text" maxLength={60} placeholder={`Corte ${modalCorteAnterior.corte || 'DD/MM/AAAA'}`} className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-3 py-2.5 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={modalCorteAnterior.nombre} onChange={e => setModalCorteAnterior(prev => ({ ...prev, nombre: e.target.value }))} />
              </div>
            </div>

            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Excel de padrón de ese corte *</label>
            <label className="mt-1 mb-4 flex items-center gap-2 bg-slate-50 hover:bg-beige-50 border-2 border-dashed border-slate-300 hover:border-beige-400 rounded-xl px-4 py-3 cursor-pointer transition-colors">
              <FileUp className="w-4 h-4 text-beige-600 shrink-0" />
              <span className={`text-sm font-bold truncate ${modalCorteAnterior.archivoPadron ? 'text-slate-800' : 'text-slate-400'}`}>{modalCorteAnterior.archivoPadron ? modalCorteAnterior.archivoPadron.name : 'Seleccionar archivo .xlsx (mismo formato que el padrón de siempre)'}</span>
              <input type="file" className="hidden" accept=".xlsx,.xls" onChange={e => { const file = e.target.files[0]; if (file) setModalCorteAnterior(prev => ({ ...prev, archivoPadron: file, error: '' })); e.target.value = null; }} />
            </label>

            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">¿Con qué armado de extraordinarias?</label>
            <select className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-3 py-2.5 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={modalCorteAnterior.fuente} onChange={e => setModalCorteAnterior(prev => ({ ...prev, fuente: e.target.value, error: '' }))}>
              <option value="actual">El armado actual</option>
              <option value="json">Un respaldo (.json) de ese momento</option>
              {versionesExtra.map(v => <option key={v.id} value={v.id}>El armado de la versión "{v.nombre}"</option>)}
            </select>
            <p className="text-[10px] text-slate-400 mt-1 ml-1 mb-3">
              {modalCorteAnterior.fuente === 'actual' ? 'Muestra cómo quedaría tu armado de hoy con el padrón de ese corte (sirve para ver cuánto cambió solo el padrón).' : modalCorteAnterior.fuente === 'json' ? 'El .json que descarga el botón "Respaldo" de la Mesa de Diseño: reproduce exactamente el armado que tenías entonces.' : 'Recalcula el armado de esa versión con el padrón de este corte (útil para corregir una versión que se guardó con otro padrón).'}
            </p>
            {modalCorteAnterior.fuente === 'json' && (
              <label className="mb-3 flex items-center gap-2 bg-slate-50 hover:bg-beige-50 border-2 border-dashed border-slate-300 hover:border-beige-400 rounded-xl px-4 py-3 cursor-pointer transition-colors">
                <FileUp className="w-4 h-4 text-beige-600 shrink-0" />
                <span className={`text-sm font-bold truncate ${modalCorteAnterior.archivoJson ? 'text-slate-800' : 'text-slate-400'}`}>{modalCorteAnterior.archivoJson ? modalCorteAnterior.archivoJson.name : 'Seleccionar respaldo .json'}</span>
                <input type="file" className="hidden" accept=".json" onChange={e => { const file = e.target.files[0]; if (file) setModalCorteAnterior(prev => ({ ...prev, archivoJson: file, error: '' })); e.target.value = null; }} />
              </label>
            )}

            {modalCorteAnterior.error && (
              <div className="mb-4 bg-red-50 border-2 border-red-200 rounded-xl px-4 py-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-red-700">{modalCorteAnterior.error}</p>
              </div>
            )}

            <div className="flex gap-3 justify-end mt-2">
              <button onClick={() => setModalCorteAnterior({ isOpen: false })} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cancelar</button>
              <button onClick={guardarCorteAnterior} disabled={modalCorteAnterior.procesando} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-black rounded-xl transition-colors text-xs flex items-center gap-2 uppercase tracking-wider shadow-md">{modalCorteAnterior.procesando ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Calcular y guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ASIGNAR SECCIÓN DE MENOS DE 100 A OTRA SECCIÓN */}
      {modalAsignarSeccion.isOpen && (() => {
        const origenN = normalizarClave(modalAsignarSeccion.origen);
        const rOrigen = remanentesBasica.remanentes[origenN];
        // Destinos posibles: cualquier sección del distrito, salvo ella misma y las que ya están
        // asignadas a otra (no hay cadenas). Primero las de su mismo municipio.
        const munOrigen = (rawElectoralData.find(m => normalizarClave(m.seccion) === origenN) || {}).municipio;
        const munDe = (secRaw) => (rawElectoralData.find(m => String(m.seccion) === String(secRaw)) || {}).municipio;
        const opciones = consolidadoB_C
          .filter(r => normalizarClave(r.seccion) !== origenN && !seccionesAsignadas[normalizarClave(r.seccion)])
          .map(r => ({ r, mismoMun: String(munDe(r.seccion)) === String(munOrigen) }))
          .sort((a, b) => (b.mismoMun - a.mismoMun) || (parseInt(a.r.seccion) - parseInt(b.r.seccion)));
        const elegida = consolidadoB_C.find(r => String(r.seccion) === String(modalAsignarSeccion.destino));
        return (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 text-left border-2 border-slate-200">
            <h3 className="text-2xl font-black tracking-tight text-slate-900 mb-1">Asignar a otra sección</h3>
            <p className="text-xs font-bold text-slate-500 mb-5">La sección {f4(modalAsignarSeccion.origen)} tiene menos de 100 electores y no se proyecta. Sus electores irán a votar a la sección que elijas: su padrón y lista se suman allá (puede subir la proyección) y sus folios se generan en esa sección.</p>
            <div className="grid grid-cols-2 gap-2 mb-5">
              <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 text-center"><p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Padrón a asignar</p><p className="text-lg font-black text-slate-800">{(rOrigen ? rOrigen.pad : 0).toLocaleString('es-MX')}</p></div>
              <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 text-center"><p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Lista a asignar</p><p className="text-lg font-black text-slate-800">{(rOrigen ? rOrigen.lis : 0).toLocaleString('es-MX')}</p></div>
            </div>
            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Sección que la recibe</label>
            <select className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={modalAsignarSeccion.destino} onChange={e => setModalAsignarSeccion(prev => ({ ...prev, destino: e.target.value }))}>
              <option value="">-- SELECCIONA SECCIÓN --</option>
              {opciones.map(({ r, mismoMun }) => (
                <option key={r.seccion} value={r.seccion}>{f4(r.seccion)} · básica P {Number(r.padronRestante).toLocaleString('es-MX')} · {r.countPadron > 0 ? `${r.countPadron} casilla(s)` : 'no instala'}{mismoMun ? '' : ' · otro municipio'}</option>
              ))}
            </select>
            {elegida && rOrigen && (() => {
              const nuevoPad = Number(elegida.padronRestante) + rOrigen.pad;
              const antes = elegida.countPadron;
              const tieneExtra = remanentesBasica.remanentes[normalizarClave(elegida.seccion)]?.tieneExtra;
              const despues = (!tieneExtra && nuevoPad > 0 && nuevoPad < 100) ? 0 : (nuevoPad > 0 ? Math.ceil(nuevoPad / BOOTH_LIMIT) || 1 : 0);
              return (
                <p className={`text-xs font-bold mt-2 rounded-lg px-3 py-2 border ${despues === 0 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  La básica de la sección {f4(elegida.seccion)} pasaría de {Number(elegida.padronRestante).toLocaleString('es-MX')} a {nuevoPad.toLocaleString('es-MX')} electores: {antes === despues ? `sigue con ${despues} casilla(s)` : `pasa de ${antes} a ${despues} casilla(s)`}.{despues === 0 ? ' Aun así no llega a 100: no se proyectaría.' : ''}
                </p>
              );
            })()}
            <div className="flex gap-3 justify-end mt-6">
              <button onClick={() => setModalAsignarSeccion({ isOpen: false, origen: '', destino: '' })} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cancelar</button>
              <button onClick={guardarAsignacionSeccion} disabled={!modalAsignarSeccion.destino} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-black rounded-xl transition-colors text-xs uppercase tracking-wider shadow-md">Asignar</button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* MODAL ESPECIALES: se ven, se agregan y se borran aquí (ya no aparecen entre las extraordinarias) */}
      {modalEspecialConfig.isOpen && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 text-left border-2 border-slate-200 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <h3 className="text-2xl font-black tracking-tight text-slate-900 mb-1">Casillas especiales</h3>
            <p className="text-xs font-bold text-slate-500 mb-5">Se instalan en una sección y no se arman con manzanas. Aquí puedes verlas, agregarlas o borrarlas.</p>

            <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-2">En este distrito ({especialesOrdenadas.length})</p>
            {especialesOrdenadas.length === 0 ? (
              <p className="text-xs font-bold text-slate-400 bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl px-4 py-3 mb-6">Todavía no hay casillas especiales.</p>
            ) : (
              <div className="border-2 border-slate-200 rounded-xl divide-y divide-slate-100 mb-6 max-h-56 overflow-y-auto custom-scrollbar">
                {especialesOrdenadas.map(c => (
                  <div key={c.uid} className="flex items-center justify-between gap-2 px-3 py-2">
                    {especialPorBorrar === c.uid ? (
                      <>
                        <span className="text-xs font-bold text-red-700">¿Seguro que quieres borrar {String(c.tipo)} de la sección {f4(c.sede?.seccion)}?</span>
                        <span className="flex gap-1.5 shrink-0">
                          <button onClick={() => borrarCasillaEspecial(c.uid)} className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase">Sí, borrar</button>
                          <button onClick={() => setEspecialPorBorrar(null)} className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase">No</button>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="flex items-center gap-2">
                          <span className="bg-oxford-500 text-white px-2 py-0.5 rounded-md font-black text-xs">{String(c.tipo)}</span>
                          <span className="text-sm font-black text-slate-700">Sección {f4(c.sede?.seccion)}</span>
                        </span>
                        <button onClick={() => setEspecialPorBorrar(c.uid)} title={`Borrar ${String(c.tipo)} de la sección ${f4(c.sede?.seccion)}`} className="text-slate-400 hover:text-red-600 p-1.5 rounded-md hover:bg-red-50 transition-colors"><Trash2 className="w-4 h-4" /></button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            <p className="inline-flex items-center gap-1.5 w-fit bg-beige-400 text-slate-950 text-xs font-bold px-3.5 py-1 rounded-l-md rounded-r-full mb-3">Agregar especial</p>
            <div className="space-y-4 mb-6">
                <div>
                    <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Sección donde se instala</label>
                    <select className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={especialForm.seccion} onChange={e => setEspecialForm({ seccion: e.target.value, tipo: e.target.value ? siguienteEspecialLibre(e.target.value) : 'S1' })}>
                        <option value="">-- SELECCIONA SECCIÓN --</option>
                        {sectionsPorNumero.map(s => <option key={s} value={s}>{f4(s)}</option>)}
                    </select>
                </div>
                <div>
                    <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Nomenclatura (S1, S2…)</label>
                    <input type="text" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={especialForm.tipo} onChange={e => setEspecialForm({...especialForm, tipo: String(e.target.value).toUpperCase()})} placeholder="S1" />
                    {errorEspecial && <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 mt-2 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {errorEspecial}</p>}
                </div>
            </div>

            <div className="flex gap-3 justify-end">
              <button onClick={() => { setEspecialPorBorrar(null); setModalEspecialConfig({ isOpen: false }); }} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cerrar</button>
              <button onClick={agregarCasillaEspecial} disabled={!especialForm.seccion || !especialForm.tipo || !!errorEspecial} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-black rounded-xl transition-colors text-xs flex items-center gap-2 uppercase tracking-wider shadow-md"><Plus className="w-4 h-4" /> Agregar</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SIGUIENTE PASO (después de armar Extraordinarias) */}
      {modalSiguientePaso && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 text-left border-2 border-slate-200">
            <div className="flex items-center gap-3 mb-1">
              <div className="bg-pink-600 text-white p-2 rounded-xl shrink-0"><Flag className="w-5 h-5" /></div>
              <h3 className="text-xl font-black tracking-tight text-slate-900">¿Ya terminaste de armar tus casillas?</h3>
            </div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6 ml-1">Esto sigue</p>

            <div className="space-y-4 mb-8">
              <div className="flex gap-3 bg-beige-100 border-2 border-beige-300 rounded-2xl p-4">
                <Send className="w-5 h-5 text-pink-600 shrink-0 mt-0.5" />
                <p className="text-sm font-bold text-slate-700 leading-snug">
                  Ve a <span className="text-oxford-700">Proyección → Listado de Casillas</span> y descarga el reporte <span className="text-oxford-700">"Proyección Oficial INE"</span> — es el que se envía a la Junta Local.
                </p>
              </div>
              <div className="flex gap-3 bg-slate-50 border-2 border-slate-200 rounded-2xl p-4">
                <Star className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                <p className="text-sm font-bold text-slate-600 leading-snug">
                  No olvides agregar ahí mismo tus <span className="text-slate-800">Casillas Especiales</span>, si todavía no lo has hecho.
                </p>
              </div>
            </div>

            <div className="flex gap-3 justify-end">
              <button onClick={() => setModalSiguientePaso(false)} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cerrar</button>
              <button onClick={() => { setView('final'); setProyeccionTab('listado'); setModalSiguientePaso(false); }} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 text-white font-black rounded-xl transition-colors text-xs flex items-center gap-2 uppercase tracking-wider shadow-md"><ArrowRight className="w-4 h-4" /> Ir a Listado de Casillas</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN */}
      {modalConfig.isOpen && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto">
          <div className={`bg-white p-8 rounded-3xl shadow-2xl ${modalConfig.onSecondary ? 'max-w-lg' : 'max-w-sm'} w-full mx-4 text-center border-2 border-slate-200`}>
            {modalConfig.peligro ? <Trash2 className="w-14 h-14 text-red-600 mx-auto mb-4" /> : <AlertTriangle className="w-14 h-14 text-pink-600 mx-auto mb-4" />}
            <h3 className="text-xl font-black text-slate-900 mb-2">{modalConfig.peligro ? '¿Estás seguro?' : 'Confirmar acción'}</h3>
            <p className="text-sm text-slate-600 mb-8 font-bold">{modalConfig.message}</p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button onClick={() => setModalConfig({ isOpen: false, message: '', onConfirm: null })} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase tracking-wider rounded-xl transition-colors text-xs">Cancelar</button>
              {modalConfig.onSecondary && (
                <button onClick={() => { try { modalConfig.onSecondary(); } finally { setModalConfig({ isOpen: false, message: '', onConfirm: null }); } }} className="px-5 py-2.5 bg-white border-2 border-pink-600 text-pink-700 hover:bg-pink-50 font-black uppercase tracking-wider rounded-xl transition-colors text-xs">{modalConfig.secondaryLabel || 'Otra opción'}</button>
              )}
              {modalConfig.onConfirm && (
                <button onClick={() => { try { modalConfig.onConfirm(); } finally { setModalConfig({ isOpen: false, message: '', onConfirm: null }); } }} className={`px-5 py-2.5 text-white font-black uppercase tracking-wider rounded-xl transition-colors shadow-md text-xs ${modalConfig.peligro ? 'bg-red-600 hover:bg-red-700' : 'bg-pink-600 hover:bg-pink-700'}`}>{modalConfig.confirmLabel || 'Confirmar'}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ASIGNACIÓN DE DOMICILIO */}
      {modalUbicacionConfig.isOpen && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm pointer-events-auto p-4">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-lg w-full mx-4 text-left border-2 border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-2xl font-black tracking-tight text-slate-900 mb-1 flex items-center gap-2"><Building2 className="w-6 h-6 text-pink-600" /> Asignar Domicilio</h3>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-6">{modalUbicacionConfig.claves?.length || 0} casilla(s) seleccionada(s)</p>

            <div className="space-y-4 mb-8">
                <div>
                    <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Tipo de Domicilio</label>
                    <select className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={formUbicacionDraft.tipoDomicilio} onChange={e => setFormUbicacionDraft({ ...formUbicacionDraft, tipoDomicilio: e.target.value })}>
                        <option value="">-- SELECCIONA --</option>
                        {CATALOGO_TIPO_DOMICILIO.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                </div>
                <div>
                    <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Domicilio</label>
                    <input type="text" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={formUbicacionDraft.domicilio} onChange={e => setFormUbicacionDraft({ ...formUbicacionDraft, domicilio: e.target.value })} placeholder="Calle, número, colonia, código postal, municipio" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Ubicación</label>
                        <input type="text" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={formUbicacionDraft.ubicacion} onChange={e => setFormUbicacionDraft({ ...formUbicacionDraft, ubicacion: e.target.value })} placeholder="Ej. Escuela Primaria..." />
                    </div>
                    <div>
                        <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Referencia</label>
                        <input type="text" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={formUbicacionDraft.referencia} onChange={e => setFormUbicacionDraft({ ...formUbicacionDraft, referencia: e.target.value })} placeholder="Ej. Esquina con..." />
                    </div>
                </div>
                <div>
                    <label className="text-[10px] font-black uppercase text-slate-500 ml-1 tracking-widest">Nombre Propietario</label>
                    <input type="text" className="w-full bg-slate-50 border-2 border-slate-300 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-pink-500 outline-none mt-1 text-slate-800" value={formUbicacionDraft.nombrePropietario} onChange={e => setFormUbicacionDraft({ ...formUbicacionDraft, nombrePropietario: e.target.value })} />
                </div>
            </div>

            <div className="flex gap-3 justify-end">
              <button onClick={() => { setModalUbicacionConfig({ isOpen: false }); setSeleccionUbicacion([]); }} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl transition-colors text-xs uppercase tracking-wider">Cancelar</button>
              <button onClick={() => { asignarDomicilioAClaves(modalUbicacionConfig.claves, formUbicacionDraft); setModalUbicacionConfig({ isOpen: false }); setSeleccionUbicacion([]); }} disabled={!formUbicacionDraft.tipoDomicilio || !formUbicacionDraft.domicilio} className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-black rounded-xl transition-colors text-xs flex items-center gap-2 uppercase tracking-wider shadow-md"><Save className="w-4 h-4" /> Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import ReactDOM from 'react-dom/client';
ReactDOM.createRoot(document.getElementById('root')).render(<App />);