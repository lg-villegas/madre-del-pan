// Tipos compartidos del agente de WhatsApp de Madre del Pan.

export type TipoContacto = "cliente" | "proveedor" | "equipo";

export interface Contacto {
  id: string;
  telefono: string; // solo dígitos, con código de país: 56912345678
  nombre: string | null;
  tipo: TipoContacto;
  notas: string | null;
  ultimo_entrante_at: string | null;
  pausado_hasta: string | null;
  necesita_olga: boolean;
}

/** Un aviso que llegó del proveedor, ya traducido a un formato común. */
export type Evento =
  | {
    tipo: "entrante";
    id: string; // id del mensaje en WhatsApp (sirve para no procesarlo dos veces)
    de: string; // teléfono del cliente, solo dígitos
    nombre?: string;
    fecha: Date;
    clase: "texto" | "imagen" | "audio" | "otro";
    texto?: string;
    imagen?: { id?: string; link?: string; mime?: string; caption?: string };
    /** Nota de voz: se baja igual que una foto y se transcribe. */
    audio?: { id?: string; link?: string; mime?: string };
  }
  | {
    // Mensaje que Olga mandó a mano desde la app WhatsApp Business (coexistencia).
    tipo: "eco";
    id: string;
    para: string;
    fecha: Date;
    texto?: string;
  };

export interface MensajeGuardado {
  direccion: "entrante" | "saliente" | "eco";
  texto: string | null;
  clase: "texto" | "imagen" | "audio" | "plantilla" | "otro";
  created_at: string;
}

export interface Producto {
  id: string;
  nombre: string;
  categoria: string | null;
  unidad_venta: string; // 'unidad' o 'g'
  precio_venta: number;
  /** Días de anticipación para pedirlo (canapés, sin gluten: 1). 0 = se vende de vitrina. */
  anticipacion_dias?: number;
  /** Solo se hace cuando lo piden. */
  por_encargo?: boolean;
  /** Días de la semana en que se hace (0 domingo … 6 sábado). null o ausente: todos los días. */
  dias_horneado?: number[] | null;
}

/** Algo que Olga o el dueño quieren que el asistente sepa y diga (pan de jamón grande estos días…). */
export interface Indicacion {
  id: string;
  texto: string;
  hasta: string | null; // AAAA-MM-DD, último día en que vale
}

/** Lo que se puede vender hoy de un producto: stock menos lo reservado en pedidos que se retiran hoy. */
export interface Disponible {
  producto_id: string;
  nombre: string;
  unidad_venta: string;
  por_encargo: boolean;
  anticipacion_dias: number;
  dias_horneado?: number[] | null;
  deberia_haber: number | null;
  reservado: number;
  disponible: number | null; // null: hoy no hay conteo
}

export type TipoPago = "al_retirar" | "transferencia";
export type PagoEstado = "pendiente" | "comprobante" | "verificado" | "rechazado";

export interface ResultadoPedido {
  ok: boolean;
  pedido_id?: string;
  estado?: string;
  total?: number;
  sin_conteo?: string[];
  problemas?: { tipo: string; detalle: string; producto?: string; disponible?: number; desde?: string }[];
}

export interface DatosComprobante {
  es_comprobante: boolean;
  monto: number | null;
  fecha: string | null;
  banco: string | null;
  destinatario: string | null;
  codigo: string | null;
}

export type FormaPago = "efectivo" | "transbank" | "transferencia" | "debe" | "otro";

export interface Horario {
  dia_semana: number; // 0 domingo
  abre: string; // 'HH:MM:SS'
  cierra: string;
}

export interface ItemPedido {
  producto_id: string | null;
  descripcion: string;
  cantidad: number;
  unidad: "unidad" | "g";
  precio_unitario: number | null;
  subtotal: number | null;
}

export interface Pedido {
  id: string;
  estado: string;
  tipo_pago?: TipoPago;
  pago_estado?: PagoEstado;
  confirmado_auto?: boolean;
  retiro_at: string | null;
  nombre_cliente: string | null;
  total_estimado: number | null;
  notas: string | null;
  created_at: string;
  items?: ItemPedido[];
  telefono?: string;
}

import type { DatosBoleta } from "../_shared/boletas.ts";
export type { DatosBoleta, LineaBoleta } from "../_shared/boletas.ts";

export interface Factura {
  id: string;
  fecha: string;
  proveedor: string | null;
  numero: string | null;
  total: number | null;
  datos_leidos: DatosBoleta;
  estado: "pendiente" | "revisada";
  created_at: string;
}

/** Todo lo que el agente necesita de la base de datos. */
export interface Db {
  /** Guarda el mensaje. Devuelve false si ya estaba (WhatsApp lo reenvió). */
  registrarMensaje(m: {
    wa_id: string;
    contacto_id: string | null;
    direccion: "entrante" | "saliente" | "eco";
    clase: "texto" | "imagen" | "audio" | "plantilla" | "otro";
    texto: string | null;
    media_path?: string | null;
    enviado_por: "agente" | "cliente" | "olga";
  }): Promise<boolean>;
  contacto(telefono: string): Promise<Contacto | null>;
  crearContacto(c: { telefono: string; nombre: string | null; tipo: TipoContacto }): Promise<Contacto>;
  actualizarContacto(id: string, cambios: Partial<Omit<Contacto, "id" | "telefono">>): Promise<void>;
  historial(contactoId: string, limite: number): Promise<MensajeGuardado[]>;
  salientesDelMes(): Promise<number>;
  /** Devuelve false si el aviso de tope de ese mes ya existía. */
  avisarTope(mes: string, texto: string): Promise<boolean>;
  aviso(a: { tipo: "pedido" | "pago" | "derivado" | "sin_stock" | "proveedor" | "error"; texto: string; contacto_id?: string | null; pedido_id?: string | null }): Promise<void>;
  productosActivos(): Promise<Producto[]>;
  horarios(): Promise<Horario[]>;
  diasCerrados(desde: string, hasta: string): Promise<{ fecha: string; motivo: string | null }[]>;
  pedidosDeContacto(contactoId: string, limite: number): Promise<Pedido[]>;
  pedidosAbiertos(): Promise<Pedido[]>;
  cambiarEstadoPedido(id: string, estado: string): Promise<Pedido | null>;
  /** Guarda la foto en la carpeta privada "boletas" (carpeta "comprobantes" para los pagos). */
  guardarFotoBoleta(bytes: Uint8Array, mime: string, carpeta?: string): Promise<string>;
  crearFactura(f: { fecha: string; proveedor: string | null; numero: string | null; total: number | null; foto_path: string; datos_leidos: DatosBoleta }): Promise<string>;
  ultimaFacturaPendiente(): Promise<Factura | null>;
  /** Guarda la boleta en Compras / Gastos con la misma regla que la app (registrar_boleta_automatica). Devuelve cuántas líneas. */
  confirmarFactura(id: string): Promise<number>;
  /** Nombres de los ingredientes, para que la lectura de boletas los reconozca. */
  ingredientes(): Promise<string[]>;
  /** Lo que se puede vender ese día (AAAA-MM-DD): stock menos lo reservado. Solo hoy tiene números. */
  disponible(fecha: string): Promise<Disponible[]>;
  /** Crea el pedido y lo confirma solo si hay stock (wa_crear_pedido, con candado). */
  crearPedidoAuto(p: { contacto_id: string; nombre: string | null; retiro_at: string; items: { producto_id: string; cantidad: number }[]; notas: string | null; tipo_pago: TipoPago }): Promise<ResultadoPedido>;
  /** El último pedido abierto del cliente que se paga por transferencia y todavía no tiene comprobante bueno. */
  pedidoPorPagar(contactoId: string): Promise<Pedido | null>;
  guardarComprobante(pedidoId: string, path: string | null, datos: DatosComprobante): Promise<void>;
  marcarPago(pedidoId: string, estado: PagoEstado): Promise<void>;
  /** Pedidos abiertos, para el resumen de Olga. */
  pedidosParaResumen(): Promise<Pedido[]>;
  /** Lo que pidieron hoy por WhatsApp y no había. */
  sinStockHoy(): Promise<{ producto: string; veces: number }[]>;
  /** Guarda el resumen de ese día y hora. false si ya existía (no se manda dos veces). */
  registrarResumen(fecha: string, hora: number, texto: string): Promise<boolean>;
  /** Cuándo se armó el último resumen, para contar los pedidos nuevos. */
  ultimoResumen(): Promise<string | null>;
  marcarResumenEnviado(fecha: string, hora: number): Promise<void>;
  /** Días de anticipación y si es solo por encargo (lo pide Olga o el dueño). */
  configurarEncargo(productoId: string, anticipacionDias: number, porEncargo: boolean): Promise<void>;
  /** Anota en Demanda perdida lo que un cliente pidió por WhatsApp y no había. */
  anotarSinStock(d: { producto_id: string | null; producto_texto: string | null; cantidad: number | null; contacto_id: string }): Promise<void>;
  /** Clientes con fiado por pagar, de mayor a menor. */
  fiadoPendiente(): Promise<{ nombre: string | null; telefono: string | null; saldo: number; ultimo_fiado: string | null }[]>;
  /** Marca el pedido entregado y lo pasa a Ventas. Devuelve cuántas ventas creó. */
  entregarPedido(id: string, formaPago: FormaPago): Promise<number>;
  descartarFactura(id: string): Promise<void>;
  /** Indicaciones vigentes hoy, de la más antigua a la más nueva. */
  indicaciones(): Promise<Indicacion[]>;
  marca(): Promise<string | null>;
  agregarIndicacion(texto: string, hasta: string | null): Promise<string>;
  quitarIndicacion(id: string): Promise<void>;
  /** Días en que se hace un producto (0 domingo … 6 sábado); null = todos. */
  configurarDiasHorneado(productoId: string, dias: number[] | null): Promise<void>;
  /** Guarda el conteo (cierre) o la producción del día, igual que la app. Devuelve cuántas filas guardó. */
  registrarStock(tipo: "conteo" | "produccion", fecha: string, filas: { producto_id: string; cantidad: number; teorico?: number | null }[]): Promise<number>;
  /** Borra el último registro de conteo o producción hecho por WhatsApp desde esa hora, y dice qué borró. */
  deshacerStockWhatsapp(desde: string): Promise<{ tipo: "conteo" | "produccion"; producto: string; cantidad: number }[]>;
  /** Guarda el texto de una nota de voz en su mensaje. */
  guardarTranscripcion(waId: string, texto: string): Promise<void>;
  /** Notas de voz transcritas hoy (hora de Chile), para no pasar el límite gratis de Gemini. */
  audiosHoy(): Promise<number>;
  /** Contactos marcados como proveedor. */
  proveedores(): Promise<Contacto[]>;
  /** Avisos de esos tipos desde esa fecha (para el resumen de Olga). */
  avisosDesde(desde: string | null, tipos: string[]): Promise<{ tipo: string; texto: string; created_at: string }[]>;
}

/** Envío y descarga por el proveedor de WhatsApp. */
export interface Proveedor {
  nombre: string;
  enviarTexto(para: string, texto: string): Promise<string | null>; // id del mensaje enviado
  /** Mensaje con plantilla aprobada (para escribir fuera de las 24 horas; Meta lo cobra). */
  enviarPlantilla?(para: string, nombre: string, idioma: string, parametros: string[]): Promise<string | null>;
  descargarImagen(img: NonNullable<Extract<Evento, { tipo: "entrante" }>["imagen"]>): Promise<{ bytes: Uint8Array; mime: string }>;
}
