import {
  AlignmentType,
  convertInchesToTwip,
  Document,
  HeadingLevel,
  type IPropertiesOptions,
  Packer,
  Paragraph,
  TextRun,
} from "docx"

type ValueOf<T> = T[keyof T]
type Mutable<T> = {
  -readonly [P in keyof T]: T[P]
}

export type DocxExportSettings = {
  title?: string
  subject?: string
  creator?: string
  description?: string
  pageMargins?: {
    top: number
    right: number
    bottom: number
    left: number
  }
  fontFamily?: string
  fontSize?: number
  lineSpacing?: number
  paragraphSpacing?: {
    before: number
    after: number
  }
  headingFontFamily?: string
  headingSizes?: {
    h1: number
    h2: number
    h3: number
    h4: number
    h5: number
    h6: number
  }
  preset?: "research" | "apa" | "mla" | "chicago" | "custom"
}

const RESEARCH_PRESET = {
  pageMargins: { top: 1, right: 1, bottom: 1, left: 1 },
  fontFamily: "Times New Roman",
  fontSize: 12,
  lineSpacing: 2.0,
  paragraphSpacing: { before: 0, after: 0 },
  headingFontFamily: "Times New Roman",
  headingSizes: { h1: 14, h2: 13, h3: 12, h4: 12, h5: 12, h6: 12 },
}

const APA_PRESET = {
  pageMargins: { top: 1, right: 1, bottom: 1, left: 1 },
  fontFamily: "Times New Roman",
  fontSize: 12,
  lineSpacing: 2.0,
  paragraphSpacing: { before: 0, after: 0 },
  headingFontFamily: "Times New Roman",
  headingSizes: { h1: 12, h2: 12, h3: 12, h4: 12, h5: 12, h6: 12 },
}

const MLA_PRESET = {
  pageMargins: { top: 1, right: 1, bottom: 1, left: 1 },
  fontFamily: "Times New Roman",
  fontSize: 12,
  lineSpacing: 2.0,
  paragraphSpacing: { before: 0, after: 0 },
  headingFontFamily: "Times New Roman",
  headingSizes: { h1: 12, h2: 12, h3: 12, h4: 12, h5: 12, h6: 12 },
}

const CHICAGO_PRESET = {
  pageMargins: { top: 1, right: 1, bottom: 1, left: 1 },
  fontFamily: "Times New Roman",
  fontSize: 12,
  lineSpacing: 2.0,
  paragraphSpacing: { before: 0, after: 0 },
  headingFontFamily: "Times New Roman",
  headingSizes: { h1: 14, h2: 13, h3: 12, h4: 12, h5: 12, h6: 12 },
}

const CUSTOM_PRESET = {
  pageMargins: { top: 1, right: 1, bottom: 1, left: 1 },
  fontFamily: "Calibri",
  fontSize: 11,
  lineSpacing: 1.15,
  paragraphSpacing: { before: 0, after: 8 },
  headingFontFamily: "Calibri",
  headingSizes: { h1: 16, h2: 14, h3: 12, h4: 11, h5: 11, h6: 11 },
}

function getPresetConfig(preset?: string) {
  switch (preset) {
    case "research":
      return RESEARCH_PRESET
    case "apa":
      return APA_PRESET
    case "mla":
      return MLA_PRESET
    case "chicago":
      return CHICAGO_PRESET
    case "custom":
    default:
      return CUSTOM_PRESET
  }
}

function mergeSettings(userSettings: DocxExportSettings = {}) {
  const preset = getPresetConfig(userSettings.preset || "research")
  return {
    ...preset,
    ...userSettings,
    preset: userSettings.preset || "research",
    pageMargins: { ...preset.pageMargins, ...userSettings.pageMargins },
    paragraphSpacing: {
      ...preset.paragraphSpacing,
      ...userSettings.paragraphSpacing,
    },
    headingSizes: { ...preset.headingSizes, ...userSettings.headingSizes },
  }
}

type ConversionContext = {
  settings: ReturnType<typeof mergeSettings>
}

export async function exportToDocx(
  tiptapJson: unknown,
  filename: string = "document.docx",
  settings: DocxExportSettings = {}
) {
  const mergedSettings = mergeSettings(settings)
  const context: ConversionContext = { settings: mergedSettings }
  const sections = convertTipTapToDocx(tiptapJson, context)

  const extraProperties: Pick<
    Mutable<IPropertiesOptions>,
    "creator" | "title" | "description" | "subject"
  > = {}
  if (mergedSettings.title) extraProperties.title = mergedSettings.title
  if (mergedSettings.subject) extraProperties.subject = mergedSettings.subject
  if (mergedSettings.creator) extraProperties.creator = mergedSettings.creator

  const doc = new Document({
    ...extraProperties,
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(mergedSettings.pageMargins.top),
              right: convertInchesToTwip(mergedSettings.pageMargins.right),
              bottom: convertInchesToTwip(mergedSettings.pageMargins.bottom),
              left: convertInchesToTwip(mergedSettings.pageMargins.left),
            },
          },
        },
        children: sections,
      },
    ],
  })

  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function convertTipTapToDocx(content: unknown, context: ConversionContext) {
  const paragraphs: unknown[] = []
  const c = content as { content?: unknown[] }
  if (!c || !c.content) return paragraphs

  for (const node of c.content) {
    const converted = convertNode(node, context)
    if (converted) {
      if (Array.isArray(converted)) paragraphs.push(...converted)
      else paragraphs.push(converted)
    }
  }
  return paragraphs
}

function convertNode(node: unknown, context: ConversionContext): unknown {
  const n = node as {
    type: string
    attrs?: Record<string, unknown>
    content?: unknown[]
  }
  switch (n.type) {
    case "paragraph":
      return convertParagraph(n, context)
    case "heading":
      return convertHeading(n, context)
    case "bulletList":
      return convertBulletList(n, context)
    case "orderedList":
      return convertOrderedList(n, context)
    case "listItem":
      return convertListItem(n, context)
    case "codeBlock":
      return convertCodeBlock(n, context)
    case "blockquote":
      return convertBlockquote(n, context)
    case "horizontalRule":
      return new Paragraph({
        text: "_______________________________________________",
        alignment: AlignmentType.CENTER,
      })
    default:
      return convertParagraph(n, context)
  }
}

function convertParagraph(
  node: { attrs?: Record<string, unknown>; content?: unknown[] },
  context: ConversionContext
) {
  const textRuns = extractTextRuns(node.content || [], context)
  const { settings } = context
  const alignment = node.attrs?.textAlign
    ? getAlignment(node.attrs.textAlign as string)
    : AlignmentType.LEFT
  return new Paragraph({
    children: textRuns.length > 0 ? textRuns : [new TextRun({ text: "" })],
    alignment,
    spacing: {
      before: settings.paragraphSpacing.before * 20,
      after: settings.paragraphSpacing.after * 20,
      line: Math.round(settings.lineSpacing * 240),
      lineRule: "auto" as never,
    },
  })
}

function convertHeading(
  node: { attrs?: Record<string, unknown>; content?: unknown[] },
  context: ConversionContext
) {
  const level = (node.attrs?.level as number) || 1
  const { settings } = context
  if (settings.preset === "apa") return convertAPAHeading(node, level, context)
  const textRuns = extractTextRuns(node.content || [], context, true, level)
  const headingLevels: Record<number, ValueOf<typeof HeadingLevel>> = {
    1: HeadingLevel.HEADING_1,
    2: HeadingLevel.HEADING_2,
    3: HeadingLevel.HEADING_3,
    4: HeadingLevel.HEADING_4,
    5: HeadingLevel.HEADING_5,
    6: HeadingLevel.HEADING_6,
  }
  return new Paragraph({
    children: textRuns,
    heading: headingLevels[level] || HeadingLevel.HEADING_1,
    spacing: {
      before: settings.paragraphSpacing.before * 20,
      after: settings.paragraphSpacing.after * 20,
      line: Math.round(settings.lineSpacing * 240),
      lineRule: "auto" as never,
    },
  })
}

function convertAPAHeading(
  node: { content?: unknown[] },
  level: number,
  context: ConversionContext
) {
  const { settings } = context
  const textContent = extractPlainText(node.content || [])
  const spacing = {
    before: settings.paragraphSpacing.before * 20,
    after: settings.paragraphSpacing.after * 20,
    line: Math.round(settings.lineSpacing * 240),
    lineRule: "auto" as never,
  }
  switch (level) {
    case 1:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent,
            bold: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h1 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing,
      })
    case 2:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent,
            bold: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h2 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.LEFT,
        spacing,
      })
    case 3:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent,
            bold: true,
            italics: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h3 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.LEFT,
        spacing,
      })
    case 4:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent.endsWith(".") ? textContent : textContent + ".",
            bold: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h4 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.LEFT,
        indent: { left: 720 },
        spacing,
      })
    case 5:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent.endsWith(".") ? textContent : textContent + ".",
            bold: true,
            italics: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h5 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.LEFT,
        indent: { left: 720 },
        spacing,
      })
    default:
      return new Paragraph({
        children: [
          new TextRun({
            text: textContent.endsWith(".") ? textContent : textContent + ".",
            bold: true,
            italics: true,
            font: settings.headingFontFamily,
            size: settings.headingSizes.h6 * 2,
            color: "000000",
          }),
        ],
        alignment: AlignmentType.LEFT,
        indent: { left: 720 },
        spacing,
      })
  }
}

function convertBulletList(
  node: { content?: unknown[] },
  context: ConversionContext
) {
  const paragraphs: unknown[] = []
  if (node.content) {
    for (const item of node.content) {
      const i = item as { type: string }
      if (i.type === "listItem") {
        paragraphs.push(...(convertListItem(i, context, "bullet") as unknown[]))
      }
    }
  }
  return paragraphs
}

function convertOrderedList(
  node: { content?: unknown[] },
  context: ConversionContext
) {
  const paragraphs: unknown[] = []
  if (node.content) {
    for (const item of node.content) {
      const i = item as { type: string }
      if (i.type === "listItem") {
        paragraphs.push(...(convertListItem(i, context, "number") as unknown[]))
      }
    }
  }
  return paragraphs
}

function convertListItem(
  node: { content?: unknown[] },
  context: ConversionContext,
  bulletType: "bullet" | "number" = "bullet"
) {
  const paragraphs: unknown[] = []
  const { settings } = context
  if (node.content) {
    for (const childNode of node.content) {
      const child = childNode as { type: string; content?: unknown[] }
      if (child.type === "paragraph") {
        const textRuns = extractTextRuns(child.content || [], context)
        paragraphs.push(
          new Paragraph({
            children:
              textRuns.length > 0 ? textRuns : [new TextRun({ text: "" })],
            bullet: bulletType === "bullet" ? { level: 0 } : undefined,
            numbering:
              bulletType === "number"
                ? { reference: "default-numbering", level: 0 }
                : undefined,
            spacing: {
              before: settings.paragraphSpacing.before * 20,
              after: settings.paragraphSpacing.after * 20,
              line: Math.round(settings.lineSpacing * 240),
              lineRule: "auto" as never,
            },
          })
        )
      } else {
        const converted = convertNode(childNode, context)
        if (converted)
          paragraphs.push(
            ...(Array.isArray(converted) ? converted : [converted])
          )
      }
    }
  }
  return paragraphs
}

function convertCodeBlock(
  node: { content?: unknown[] },
  _context: ConversionContext
) {
  const textContent = extractPlainText(node.content || [])
  return new Paragraph({
    children: [
      new TextRun({ text: textContent, font: "Courier New", size: 20 }),
    ],
    shading: { fill: "F5F5F5" },
  })
}

function convertBlockquote(
  node: { content?: unknown[] },
  context: ConversionContext
) {
  const paragraphs: unknown[] = []
  if (node.content) {
    for (const childNode of node.content) {
      const converted = convertNode(childNode, context)
      if (converted) {
        const parasToModify = Array.isArray(converted) ? converted : [converted]
        for (const para of parasToModify) {
          paragraphs.push(
            new Paragraph({ ...(para as object), indent: { left: 720 } })
          )
        }
      }
    }
  }
  return paragraphs
}

function extractTextRuns(
  content: unknown[],
  context: ConversionContext,
  isHeading = false,
  headingLevel = 1
): TextRun[] {
  const runs: TextRun[] = []
  const { settings } = context

  for (const item of content) {
    const i = item as {
      type: string
      text?: string
      marks?: { type: string; attrs?: Record<string, unknown> }[]
    }
    if (i.type === "text") {
      const marks = i.marks || []
      const fontSize = isHeading
        ? (settings.headingSizes as Record<string, number>)[`h${headingLevel}`]
        : settings.fontSize
      const fontFamily = isHeading
        ? settings.headingFontFamily
        : settings.fontFamily
      const runOptions: Record<string, unknown> = {
        text: i.text || "",
        font: fontFamily,
        size: fontSize * 2,
        color: "000000",
      }
      for (const mark of marks) {
        switch (mark.type) {
          case "bold":
            runOptions.bold = true
            break
          case "italic":
            runOptions.italics = true
            break
          case "underline":
            runOptions.underline = {}
            break
          case "strike":
            runOptions.strike = true
            break
          case "code":
            runOptions.font = "Courier New"
            runOptions.shading = { fill: "F5F5F5" }
            break
          case "link":
            runOptions.style = "Hyperlink"
            runOptions.color = "0563C1"
            break
        }
      }
      runs.push(new TextRun(runOptions as Parameters<typeof TextRun>[0]))
    } else if ((i as { type: string }).type === "hardBreak") {
      runs.push(new TextRun({ text: "", break: 1 }))
    }
  }
  return runs
}

function extractPlainText(content: unknown[]): string {
  let text = ""
  for (const item of content) {
    const i = item as { type: string; text?: string; content?: unknown[] }
    if (i.type === "text") text += i.text || ""
    else if (i.content) text += extractPlainText(i.content)
  }
  return text
}

function getAlignment(align: string) {
  const alignmentMap: Record<string, ValueOf<typeof AlignmentType>> = {
    left: AlignmentType.LEFT,
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
    justify: AlignmentType.JUSTIFIED,
  }
  return alignmentMap[align] || AlignmentType.LEFT
}

export function useTipTapExport(
  editor: unknown,
  settings?: DocxExportSettings
) {
  const handleExport = async (filename?: string) => {
    if (!editor) return
    const e = editor as { getJSON: () => unknown }
    const json = e.getJSON()
    await exportToDocx(json, filename || "document.docx", settings)
  }
  return { handleExport }
}
