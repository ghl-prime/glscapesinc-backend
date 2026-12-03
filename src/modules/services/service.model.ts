import { type InferSchemaType, Schema, model } from 'mongoose';

const { Mixed } = Schema.Types;

/**
 * A service page (Pavers, Turf & Sod, Fencing, ...). Imported from `content/pages/service-*.json`, where each page is
 * a set of named blocks: `<name>Hero`, `<name>Faq`, `<name>Gallery` become `hero`, `faq`, `gallery`; every other block
 * is kept, in order, in `sections` as `{ key, data }` (the data is exactly what the frontend component renders).
 */
const serviceSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    /** Route on the site, with trailing slash (`/pavers-service/`). */
    path: { type: String, required: true, trim: true },
    /** Frontend content module the page was imported from (`service-pavers`); informational. */
    source: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    summary: { type: String, trim: true, default: '' },
    icon: { type: String, trim: true },
    hero: { type: Mixed, default: {} },
    sections: { type: [new Schema({ key: { type: String, required: true }, data: Mixed }, { _id: false })], default: [] },
    faq: {
      type: new Schema(
        {
          eyebrow: String,
          title: String,
          intro: { type: [String], default: undefined },
          items: { type: [new Schema({ question: String, answer: Mixed }, { _id: false })], default: [] },
        },
        { _id: false },
      ),
      default: () => ({ items: [] }),
    },
    gallery: { type: Mixed, default: null },
    order: { type: Number, default: 0, index: true },
    isPublished: { type: Boolean, default: true, index: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

export type ServiceRecord = InferSchemaType<typeof serviceSchema>;
export const Service = model('Service', serviceSchema);
