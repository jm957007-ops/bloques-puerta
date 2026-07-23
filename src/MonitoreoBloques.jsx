import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { db } from "./firebase";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import {
  Truck,
  AlertTriangle,
  Check,
  Plus,
  Minus,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Clock,
  Hourglass,
  WifiOff,
} from "lucide-react";

// Bloques tomados de la imagen del puerto
const BLOQUES = [
  "10K", "9J", "8H", "7G", "6F", "4D", "2B",
  "1C", "1D", "1E", "1F", "1G", "1H",
];

const CAP_MAX = 6; // Máximo de contenedores por bloque
const PIN_ADMIN = "1234"; // 🔑 CAMBIA este PIN por el que quieras usar

// Documento compartido en Firestore (todos leen y escriben aquí)
const TABLERO_REF = doc(db, "tableros", "puerto");

const datosIniciales = () =>
  BLOQUES.reduce((acc, b) => {
    acc[b] = { enDescarga: 0 };
    return acc;
  }, {});

const tableroInicial = () => ({
  datos: datosIniciales(),
  ocultos: [],
  citasPendientes: 0,
  bloquesEnEspera: "",
  ultimaActualizacion: null,
});

function fusionarDatos(guardado) {
  const base = datosIniciales();
  if (guardado) {
    for (const b of BLOQUES) {
      if (guardado[b] && typeof guardado[b].enDescarga === "number") {
        base[b] = { enDescarga: guardado[b].enDescarga };
      }
    }
  }
  return base;
}

function formatFecha(iso) {
  if (!iso) return "Sin cambios registrados";
  try {
    return new Date(iso).toLocaleString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return "—";
  }
}

export default function MonitoreoBloques() {
  const [tablero, setTablero] = useState(tableroInicial);
  const [cargando, setCargando] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);

  // Modo administrador (local, no se comparte)
  const [esAdmin, setEsAdmin] = useState(false);
  const [mostrarPin, setMostrarPin] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);

  // Referencia siempre al último tablero, para escrituras rápidas
  const tableroRef = useRef(tablero);
  useEffect(() => {
    tableroRef.current = tablero;
  }, [tablero]);

  // Escuchar el tablero en tiempo real
  useEffect(() => {
    const unsub = onSnapshot(
      TABLERO_REF,
      (snap) => {
        setSinConexion(false);
        if (snap.exists()) {
          const d = snap.data();
          setTablero({
            datos: fusionarDatos(d.datos),
            ocultos: Array.isArray(d.ocultos)
              ? d.ocultos.filter((b) => BLOQUES.includes(b))
              : [],
            citasPendientes:
              typeof d.citasPendientes === "number" ? d.citasPendientes : 0,
            bloquesEnEspera:
              typeof d.bloquesEnEspera === "string" ? d.bloquesEnEspera : "",
            ultimaActualizacion: d.ultimaActualizacion || null,
          });
        } else {
          // Primera vez: crear el documento con valores en cero
          setDoc(TABLERO_REF, tableroInicial()).catch(() => {});
        }
        setCargando(false);
      },
      () => {
        setSinConexion(true);
        setCargando(false);
      }
    );
    return () => unsub();
  }, []);

  // Guardar en la nube (con actualización optimista en pantalla)
  const guardar = useCallback(async (nuevo) => {
    tableroRef.current = nuevo;
    setTablero(nuevo);
    try {
      await setDoc(TABLERO_REF, nuevo);
      setSinConexion(false);
    } catch (e) {
      setSinConexion(true);
    }
  }, []);

  const conSello = (nuevo) => ({
    ...nuevo,
    ultimaActualizacion: new Date().toISOString(),
  });

  // --- Acciones (solo se llaman en modo admin) ---
  const cambiarBloque = (b, delta) => {
    const t = tableroRef.current;
    const val = Math.max(0, t.datos[b].enDescarga + delta);
    guardar(conSello({ ...t, datos: { ...t.datos, [b]: { enDescarga: val } } }));
  };
  const fijarBloque = (b, valor) => {
    const t = tableroRef.current;
    const val = Math.max(0, parseInt(valor, 10) || 0);
    guardar(conSello({ ...t, datos: { ...t.datos, [b]: { enDescarga: val } } }));
  };
  const cambiarCitas = (delta) => {
    const t = tableroRef.current;
    guardar(conSello({ ...t, citasPendientes: Math.max(0, t.citasPendientes + delta) }));
  };
  const fijarCitas = (valor) => {
    const t = tableroRef.current;
    guardar(conSello({ ...t, citasPendientes: Math.max(0, parseInt(valor, 10) || 0) }));
  };
  const fijarEspera = (texto) => {
    const t = tableroRef.current;
    guardar(conSello({ ...t, bloquesEnEspera: String(texto).slice(0, 120) }));
  };
  const ocultarBloque = (b) => {
    const t = tableroRef.current;
    if (t.ocultos.includes(b)) return;
    guardar({ ...t, ocultos: [...t.ocultos, b] });
  };
  const mostrarBloque = (b) => {
    const t = tableroRef.current;
    guardar({ ...t, ocultos: t.ocultos.filter((x) => x !== b) });
  };
  const mostrarTodos = () => {
    const t = tableroRef.current;
    guardar({ ...t, ocultos: [] });
  };

  const intentarDesbloquear = () => {
    if (pinInput === PIN_ADMIN) {
      setEsAdmin(true);
      setMostrarPin(false);
      setPinInput("");
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const bloquesVisibles = useMemo(
    () => BLOQUES.filter((b) => !tablero.ocultos.includes(b)),
    [tablero.ocultos]
  );

  const totales = useMemo(() => {
    let enDescarga = 0, saturados = 0;
    for (const b of bloquesVisibles) {
      enDescarga += tablero.datos[b].enDescarga;
      if (tablero.datos[b].enDescarga >= CAP_MAX) saturados += 1;
    }
    return { enDescarga, saturados };
  }, [tablero.datos, bloquesVisibles]);

  if (cargando) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <div className="text-slate-500 text-lg font-medium animate-pulse">
          Conectando…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-10">
      {/* Encabezado */}
      <header className="bg-slate-900 text-white px-4 py-3 sticky top-0 z-20 shadow-lg">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-black tracking-tight leading-none">
              Monitoreo de Contenedores
            </h1>
            <p className="text-slate-400 text-[11px] mt-1 flex items-center gap-1 leading-tight">
              <Clock size={11} />
              <span className="truncate">{formatFecha(tablero.ultimaActualizacion)}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {sinConexion ? (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-red-400">
                <WifiOff size={13} /> Sin conexión
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> En vivo
              </span>
            )}
            {esAdmin ? (
              <button
                onClick={() => setEsAdmin(false)}
                className="flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 px-3 py-2 rounded-lg transition-colors"
              >
                <Unlock size={14} /> Admin
              </button>
            ) : (
              <button
                onClick={() => { setMostrarPin(true); setPinError(false); setPinInput(""); }}
                className="flex items-center gap-1.5 text-xs font-semibold bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg transition-colors"
              >
                <Lock size={14} /> Ver
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Aviso solo lectura */}
      {!esAdmin && (
        <div className="bg-slate-200 text-slate-600 text-xs px-4 py-2">
          <div className="max-w-md mx-auto flex items-center gap-2">
            <Eye size={14} />
            Modo consulta. Solo el administrador puede modificar.
          </div>
        </div>
      )}

      {/* Ventana de PIN */}
      {mostrarPin && (
        <div className="fixed inset-0 bg-black/50 z-30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-xs shadow-2xl">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-lg mb-1">
              <Lock size={18} /> Acceso de administrador
            </div>
            <p className="text-slate-500 text-sm mb-4">
              Ingresa el PIN para poder modificar los datos.
            </p>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => { setPinInput(e.target.value); setPinError(false); }}
              onKeyDown={(e) => e.key === "Enter" && intentarDesbloquear()}
              placeholder="PIN"
              className={`w-full text-center text-2xl tracking-widest font-bold border-2 rounded-xl py-3 outline-none ${
                pinError ? "border-red-400 bg-red-50" : "border-slate-200 focus:border-slate-900"
              }`}
            />
            {pinError && (
              <p className="text-red-500 text-sm mt-2 text-center">PIN incorrecto</p>
            )}
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => { setMostrarPin(false); setPinInput(""); setPinError(false); }}
                className="flex-1 py-2.5 rounded-xl font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={intentarDesbloquear}
                className="flex-1 py-2.5 rounded-xl font-bold text-white bg-slate-900 hover:bg-slate-800 transition-colors"
              >
                Entrar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-md mx-auto px-4">
        {/* Resumen */}
        <section className="grid grid-cols-2 gap-3 mt-4">
          <TarjetaResumen
            icono={<Clock size={18} />}
            etiqueta="Citas pendientes por llegar"
            valor={tablero.citasPendientes}
            color="amber"
            editable={esAdmin}
            onMenos={() => cambiarCitas(-1)}
            onMas={() => cambiarCitas(1)}
            onFijar={fijarCitas}
          />
          <TarjetaResumen
            icono={<Truck size={18} />}
            etiqueta="Cargando"
            valor={totales.enDescarga}
            color="sky"
          />
          <TarjetaResumen
            icono={<AlertTriangle size={18} />}
            etiqueta="Saturados"
            valor={totales.saturados}
            color={totales.saturados > 0 ? "red" : "slate"}
          />
          <div className="col-span-2">
            <TarjetaEspera
              texto={tablero.bloquesEnEspera}
              editable={esAdmin}
              onFijar={fijarEspera}
            />
          </div>
        </section>

        {/* Columna de bloques */}
        {bloquesVisibles.length > 0 ? (
          <section className="flex flex-col gap-2 mt-4">
            {bloquesVisibles.map((b) => (
              <FilaBloque
                key={b}
                bloque={b}
                valor={tablero.datos[b].enDescarga}
                editable={esAdmin}
                onMenos={() => cambiarBloque(b, -1)}
                onMas={() => cambiarBloque(b, 1)}
                onFijar={(v) => fijarBloque(b, v)}
                onOcultar={() => ocultarBloque(b)}
              />
            ))}
          </section>
        ) : (
          <div className="text-center text-slate-400 py-12 mt-4">
            Todos los bloques están ocultos.
          </div>
        )}

        {/* Bloques ocultos (solo administrador) */}
        {esAdmin && tablero.ocultos.length > 0 && (
          <section className="mt-5 border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 flex items-center gap-1.5">
                <EyeOff size={14} /> Ocultos ({tablero.ocultos.length})
              </h3>
              <button
                onClick={mostrarTodos}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                Mostrar todos
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {tablero.ocultos.map((b) => (
                <button
                  key={b}
                  onClick={() => mostrarBloque(b)}
                  className="flex items-center gap-1.5 text-sm font-bold bg-white border border-slate-200 hover:border-sky-400 hover:text-sky-600 text-slate-600 px-3 py-1.5 rounded-lg transition-colors"
                >
                  {b} <Eye size={14} />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function TarjetaResumen({ icono, etiqueta, valor, color, editable, onMenos, onMas, onFijar }) {
  const colores = {
    amber: "text-amber-600 bg-amber-50 border-amber-200",
    violet: "text-violet-600 bg-violet-50 border-violet-200",
    sky: "text-sky-600 bg-sky-50 border-sky-200",
    red: "text-red-600 bg-red-50 border-red-200",
    slate: "text-slate-500 bg-white border-slate-200",
  };
  const botonColor = {
    amber: "bg-amber-100 hover:bg-amber-200 text-amber-700",
    violet: "bg-violet-100 hover:bg-violet-200 text-violet-700",
  };
  return (
    <div className={`rounded-xl border p-3 flex flex-col ${colores[color]}`}>
      <div className="flex items-center gap-1.5 text-xs font-semibold leading-tight min-h-[2rem]">
        {icono}
        <span>{etiqueta}</span>
      </div>
      {editable ? (
        <div className="flex items-center gap-1.5 mt-auto pt-1">
          <button
            onClick={onMenos}
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${botonColor[color]}`}
            aria-label={`Restar ${etiqueta}`}
          >
            <Minus size={15} />
          </button>
          <input
            type="number"
            value={valor}
            onChange={(e) => onFijar(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="w-full min-w-0 text-center text-2xl font-black tabular-nums bg-transparent outline-none"
          />
          <button
            onClick={onMas}
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${botonColor[color]}`}
            aria-label={`Sumar ${etiqueta}`}
          >
            <Plus size={15} />
          </button>
        </div>
      ) : (
        <div className="text-3xl font-black mt-auto pt-0.5 tabular-nums">{valor}</div>
      )}
    </div>
  );
}

function TarjetaEspera({ texto, editable, onFijar }) {
  const nombres = texto
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50 text-violet-700 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Hourglass size={18} />
        <span>Bloques en espera</span>
        {nombres.length > 0 && (
          <span className="ml-auto text-[11px] font-bold bg-violet-200 text-violet-800 px-2 py-0.5 rounded-full">
            {nombres.length}
          </span>
        )}
      </div>

      {editable ? (
        <input
          type="text"
          value={texto}
          onChange={(e) => onFijar(e.target.value)}
          placeholder="Ej. 10K, 9J, 8H"
          className="w-full mt-2 bg-white border border-violet-200 rounded-lg px-3 py-2 text-base font-bold tracking-wide uppercase outline-none focus:border-violet-500 placeholder:font-normal placeholder:normal-case placeholder:text-violet-300"
        />
      ) : nombres.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {nombres.map((n, i) => (
            <span
              key={`${n}-${i}`}
              className="bg-white border border-violet-200 rounded-md px-2 py-1 text-base font-black tracking-wide"
            >
              {n}
            </span>
          ))}
        </div>
      ) : (
        <div className="text-sm text-violet-400 mt-2">Ninguno</div>
      )}
    </div>
  );
}

function FilaBloque({ bloque, valor, editable, onMenos, onMas, onFijar, onOcultar }) {
  const saturado = valor >= CAP_MAX;
  const casiLleno = valor === CAP_MAX - 1;
  const pct = Math.min(100, (valor / CAP_MAX) * 100);

  let borde = "border-l-slate-300";
  let barra = "bg-sky-500";
  if (saturado) { borde = "border-l-red-500"; barra = "bg-red-500"; }
  else if (casiLleno) { borde = "border-l-amber-500"; barra = "bg-amber-500"; }

  return (
    <div className={`bg-white rounded-lg border border-slate-200 border-l-4 ${borde} flex items-center gap-3 pl-2 pr-2 py-2`}>
      {editable && (
        <button
          onClick={onOcultar}
          className="w-7 h-7 flex items-center justify-center shrink-0 text-slate-300 hover:text-slate-600 hover:bg-slate-100 rounded transition-colors"
          aria-label={`Ocultar ${bloque}`}
          title="Ocultar bloque"
        >
          <EyeOff size={15} />
        </button>
      )}
      <span className="text-lg font-black tracking-wide w-11 shrink-0">{bloque}</span>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold tabular-nums text-slate-500">
            {valor}/{CAP_MAX}
          </span>
          {saturado ? (
            <span className="text-[10px] font-bold text-red-600">SATURADO</span>
          ) : casiLleno ? (
            <span className="text-[10px] font-bold text-amber-600">CASI LLENO</span>
          ) : null}
        </div>
        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barra}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      {editable ? (
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onMenos}
            className="w-8 h-8 rounded-md flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            aria-label={`Restar ${bloque}`}
          >
            <Minus size={16} />
          </button>
          <input
            type="number"
            value={valor}
            onChange={(e) => onFijar(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="w-9 text-center text-xl font-black tabular-nums bg-transparent outline-none text-sky-600"
          />
          <button
            onClick={onMas}
            className="w-8 h-8 rounded-md flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            aria-label={`Sumar ${bloque}`}
          >
            <Plus size={16} />
          </button>
        </div>
      ) : (
        <span className="text-2xl font-black tabular-nums text-sky-600 w-9 text-center shrink-0">
          {valor}
        </span>
      )}
    </div>
  );
}
