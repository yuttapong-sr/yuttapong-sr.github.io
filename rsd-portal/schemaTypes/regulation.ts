import {defineField, defineType} from 'sanity'

export const regulationType = defineType({
  name: 'regulation',
  title: 'กฎหมาย ระเบียบ และคำสั่ง',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'ชื่อเอกสาร / ประกาศ',
      type: 'string',
      validation: (rule) => rule.required().error('กรุณากรอกชื่อเอกสาร / ประกาศ'),
    }),
    defineField({
      name: 'category',
      title: 'หมวดหมู่',
      type: 'string',
      options: {
        list: [
          {title: 'พ.ร.บ.', value: 'act'},
          {title: 'ข้อบังคับ', value: 'by-law'},
          {title: 'ระเบียบ', value: 'regulation'},
          {title: 'คำสั่ง', value: 'order'},
          {title: 'ประกาศ', value: 'announcement'},
          {title: 'หลักเกณฑ์/แนวปฏิบัติ', value: 'guideline'},
        ],
        layout: 'radio',
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'year',
      title: 'ปี พ.ศ.',
      type: 'string',
      placeholder: 'เช่น 2569',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'version',
      title: 'เวอร์ชัน / หมายเหตุฉบับ (ถ้ามี)',
      type: 'string',
      placeholder: 'เช่น ฉบับแก้ไขเพิ่มเติม พ.ศ. 2569',
    }),
    defineField({
      name: 'effectiveDate',
      title: 'มีผลบังคับใช้เมื่อวันที่',
      type: 'date',
    }),
    defineField({
      name: 'publishedAt',
      title: 'วันที่เผยแพร่',
      type: 'date',
      initialValue: () => new Date().toISOString().split('T')[0],
    }),
    defineField({
      name: 'files',
      title: 'ไฟล์แนบ (รองรับ PDF, Word, Excel)',
      type: 'array',
      of: [
        defineField({
          name: 'docFile',
          title: 'ไฟล์เอกสาร',
          type: 'object',
          fields: [
            defineField({
              name: 'fileType',
              title: 'ประเภทไฟล์',
              type: 'string',
              options: {
                list: [
                  {title: 'PDF', value: 'pdf'},
                  {title: 'Word (.docx)', value: 'docx'},
                  {title: 'Excel (.xlsx)', value: 'xlsx'},
                ],
              },
              validation: (rule) => rule.required(),
            }),
            defineField({
              name: 'asset',
              title: 'อัปโหลดไฟล์',
              type: 'file',
              options: {
                accept: '.pdf,.doc,.docx,.xls,.xlsx',
              },
              validation: (rule) => rule.required(),
            }),
          ],
          preview: {
            select: {
              fileType: 'fileType',
              filename: 'asset.asset.originalFilename',
            },
            prepare({fileType, filename}) {
              return {
                title: filename || 'ไฟล์แนบ',
                subtitle: fileType ? fileType.toUpperCase() : '',
              }
            },
          },
        }),
      ],
    }),
    defineField({
      name: 'isActive',
      title: 'แสดงบนหน้าเว็บ',
      type: 'boolean',
      initialValue: true,
    }),
  ],
})