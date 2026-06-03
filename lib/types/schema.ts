import { z } from "zod";

export const FieldSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  nullable: z.boolean(),
  isRelation: z.boolean(),
  isPrimary: z.boolean(),
  isUnique: z.boolean(),
});

export const RELATION_TYPES = ["hasMany", "belongsTo", "hasOne"] as const;
export const ON_DELETE = ["cascade", "set_null", "restrict", "no_action"] as const;

export const RelationSchema = z.object({
  type: z.enum(RELATION_TYPES),
  target: z.string().min(1),
  foreignKey: z.string().min(1),
  onDelete: z.enum(ON_DELETE),
});

export const EntitySchemaSchema = z.object({
  name: z.string().min(1),
  tableName: z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case required"),
  fields: z.array(FieldSchema).min(1),
  relations: z.array(RelationSchema),
});

export const DataSchemaSchema = z.array(EntitySchemaSchema);

export type Field = z.infer<typeof FieldSchema>;
export type Relation = z.infer<typeof RelationSchema>;
export type EntitySchema = z.infer<typeof EntitySchemaSchema>;
export type DataSchema = z.infer<typeof DataSchemaSchema>;
