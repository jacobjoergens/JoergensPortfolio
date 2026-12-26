import { defineDocumentType, makeSource } from "contentlayer/source-files"
import path from 'path'
import rehypeKatex from "rehype-katex"
import remarkMath from "remark-math"

/** @type {import('contentlayer/source-files').ComputedFields} */
const computedFields = {
  slug: {
    type: "string",
    resolve: (doc) => `/${doc._raw.flattenedPath}`,
  },
  slugAsParams: {
    type: "string",
    resolve: (doc) => doc._raw.flattenedPath.split("/").slice(1).join("/"),
  },
}

export const WoodworkingProject = defineDocumentType(() => ({
  name: "WoodworkingProject",
  filePathPattern: `woodworking-projects/**/*.mdx`,
  contentType: "mdx",
  fields: {
    title: {
      type: "string",
      required: true,
    },
    year: {
      type: "string",
      description: "Shown in the project index and facts table, e.g. 2024 or 2021–2023",
    },
    cover: {
      type: "string",
      description: "Thumbnail for the project index. Defaults to the first image.",
    },
    images: {
      type: 'list',
      of: { type: 'string' },
      required: true,
    },
    material: {
      type: "string"
    }, 
    dimensions: {
      type: "string"
    },
    description: {
      type: "string"
    }
  },
  computedFields,
}))

export const ComputationalProject = defineDocumentType(() => ({
  name: "ComputationalProject",
  filePathPattern: `computational-projects/**/*.mdx`,
  contentType: "mdx",
  fields: {
    images: {
      type: 'list',
      of: { type: 'string' },
      required: false,
    },
    interactive: {
      type: "boolean",
      description: "true when the project has its own page folder under app/(categories)/computational-design/",
    },
    collaborators: {
      type: 'list',
      of: { type: 'string' },
      description: "Names shown under the category in the facts table, as first initial and last name, e.g. T. Engers. Leave out for solo work.",
    },
    collaboratorsOn: {
      type: "string",
      description: "Optional: which part of the project the collaborators worked on, e.g. On the printed petals",
    },
    title: {
      type: "string",
      required: true,
    },
    year: {
      type: "string",
      description: "Shown in the project index and facts table, e.g. 2024 or 2021–2023",
    },
    cover: {
      type: "string",
      description: "Thumbnail for the project index. Defaults to the first image.",
    },
    description: {
      type: "string"
    }
  },
  computedFields,
}))

export const ResearchProject = defineDocumentType(() => ({
  name: "ResearchProject",
  filePathPattern: `research-projects/**/*.mdx`,
  contentType: "mdx",
  fields: {
    title: {
      type: "string",
      required: true,
    },
    year: {
      type: "string",
      description: "Shown in the project index and facts table, e.g. 2024 or 2021–2023",
    },
    cover: {
      type: "string",
      description: "Thumbnail for the project index. Defaults to the first image.",
    },
    images: {
      type: 'list',
      of: { type: 'string' },
      required: true,
    },
    description: {
      type: "string"
    }
  },
  computedFields,
}))

export const CodingProject = defineDocumentType(() => ({
  name: "CodingProject",
  filePathPattern: `coding-projects/**/*.mdx`,
  contentType: "mdx",
  fields: {
    title: {
      type: "string",
      required: true,
    },
    year: {
      type: "string",
      description: "Shown in the project index and facts table, e.g. 2024 or 2021–2023",
    },
    cover: {
      type: "string",
      description: "Thumbnail for the project index. Defaults to the first image.",
    },
    images: {
      type: 'list',
      of: { type: 'string' },
      required: false,
    },
    description: {
      type: "string"
    }
  },
  computedFields,
}))

export default makeSource({
  contentDirPath: path.resolve('content'),
  documentTypes: [
    WoodworkingProject,
    ComputationalProject,
    ResearchProject,
    CodingProject,
  ],
  mdx: {
    remarkPlugins: [remarkMath],
    rehypePlugins: [rehypeKatex],
  },
})