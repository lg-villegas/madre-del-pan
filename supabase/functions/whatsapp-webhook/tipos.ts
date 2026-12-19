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
    clase: "texto" | "imagen" | "otro";
    texto?: string;
    imagen?: { id?: string; link?: string; mime?: string; caption?: string };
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
  clase: "texto" | "imagen" | "otro";
  created_at: string;
}

export interface Producto {
  id: string;
  nombre: string;
  categoria: string | null;
  unidad_venta: string; // 'unidad' o 'g'
  precio_venta: number;
}

export interface Stock {
  producto_id: string;
  nombre: string;
  unidad_venta: string;
  fecha_cierre: string | null;
  deberia_haber: number | null;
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
    clase: "texto" | "imagen" | "otro";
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
  aviso(a: { tipo: "pedido" | "derivado" | "sin_stock" | "proveedor" | "error"; texto: string; contacto_id?: string | null; pedido_id?: string | null }): Promise<void>;
  productosActivos(): Promise<Producto[]>;
  horarios(): Promise<Horario[]>;
  diasCerrados(desde: string, hasta: string): Promise<{ fecha: string; motivo: string | null }[]>;
  crearPedido(p: {
    contacto_id: string;
    nombre_cliente: string | null;
    retiro_at: string | null;
    notas: string | null;
    items: ItemPedido[];
    total_estimado: number | null;
  }): Promise<string>;
  pedidosDeContacto(contactoId: string, limite: number): Promise<Pedido[]>;
  pedidosAbiertos(): Promise<Pedido[]>;
  cambiarEstadoPedido(id: string, estado: string): Promise<Pedido | null>;
  guardarFotoBoleta(bytes: Uint8Array, mime: string): Promise<string>;
  crearFactura(f: { fecha: string; proveedor: string | null; numero: string | null; total: number | null; foto_path: string; datos_leidos: DatosBoleta }): Promise<string>;
  ultimaFacturaPendiente(): Promise<Factura | null>;
  /** Guarda la boleta en Compras / Gastos con la misma regla que la app (registrar_boleta_automatica). Devuelve cuántas líneas. */
  confirmarFactura(id: string): Promise<number>;
  /** Nombres de los ingredientes, para que la lectura de boletas los reconozca. */
  ingredientes(): Promise<string[]>;
  /** Lo que debería haber de cada producto (mismo cálculo que la pantalla Stock). Sin cierre, deberia_haber es null. */
  stock(): Promise<Stock[]>;
  /** Anota en Demanda perdida lo que un cliente pidió por WhatsApp y no había. */
  anotarSinStock(d: { producto_id: string | null; producto_texto: string | null; cantidad: number | null; contacto_id: string }): Promise<void>;
  /** Clientes con fiado por pagar, de mayor a menor. */
  fiadoPendiente(): Promise<{ nombre: string | null; telefono: string | null; saldo: number; ultimo_fiado: string | null }[]>;
  /** Marca el pedido entregado y lo pasa a Ventas. Devuelve cuántas ventas creó. */
  entregarPedido(id: string, formaPago: FormaPago): Promise<number>;
  descartarFactura(id: string): Promise<void>;
}

/** Envío y descarga por el proveedor de WhatsApp. */
export interface Proveedor {
  nombre: string;
  enviarTexto(para: string, texto: string): Promise<string | null>; // id del mensaje enviado
  descargarImagen(img: NonNullable<Extract<Evento, { tipo: "entrante" }>["imagen"]>): Promise<{ bytes: Uint8Array; mime: string }>;
}
