import {defineField, defineType} from 'sanity'

export const newsType = defineType({
  name: 'news',
  title: 'ข่าวสารและประกาศ',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'หัวข้อข่าว / ประกาศ',
      type: 'string',
      validation: (rule) => rule.required().error('กรุณากรอกหัวข้อข่าว'),
    }),
    defineField({
      name: 'displayZone',
      title: 'ตำแหน่งที่แสดงบนหน้าแรก',
      type: 'string',
      options: {
        list: [
          {title: 'ความเคลื่อนไหวและกิจกรรม (การ์ดรูปภาพ 4 คอลัมน์)', value: 'featured'},
          {title: 'ข่าวสารและประกาศล่าสุด (รายการข้อความด้านล่าง)', value: 'latest'},
        ],
        layout: 'radio',
      },
      initialValue: 'featured',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'category',
      title: 'หมวดหมู่',
      type: 'string',
      options: {
        list: [
          {title: 'ยุทธศาสตร์ & KPI', value: 'ยุทธศาสตร์ & KPI'},
          {title: 'มาตรฐานคุณภาพ ISO', value: 'มาตรฐานคุณภาพ ISO'},
          {title: 'บริหารความเสี่ยง', value: 'บริหารความเสี่ยง'},
          {title: 'ประกาศทั่วไป', value: 'ประกาศทั่วไป'},
        ],
      },
    }),
    defineField({
      name: 'mainImage',
      title: 'รูปภาพปกข่าว (สำหรับโซนการ์ด 4 คอลัมน์)',
      type: 'image',
      options: {hotspot: true},
    }),
    defineField({
      name: 'summary',
      title: 'คำโปรยสั้น ๆ (สำหรับโซนข่าวสารและประกาศล่าสุด)',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'body',
      title: 'เนื้อหาข่าวฉบับเต็ม',
      type: 'array',
      of: [
        {type: 'block'},
        {type: 'image', options: {hotspot: true}},
      ],
    }),
    defineField({
      name: 'gallery',
      title: 'ภาพบรรยากาศเพิ่มเติม (แสดงท้ายข่าว)',
      type: 'array',
      of: [
        {
          type: 'image',
          options: {hotspot: true},
          fields: [
            defineField({
              name: 'caption',
              title: 'คำบรรยายภาพ (ถ้ามี)',
              type: 'string',
            }),
          ],
        },
      ],
    }),
    defineField({
      name: 'isPublished',
      title: 'เปิดเผยแพร่บนหน้าเว็บ',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({
      name: 'publishStart',
      title: 'วันและเวลาเริ่มแสดงข่าว',
      type: 'datetime',
      initialValue: () => new Date().toISOString(),
    }),
    defineField({
      name: 'publishEnd',
      title: 'วันและเวลาสิ้นสุดการแสดงข่าว (ไม่ระบุ = แสดงตลอด)',
      type: 'datetime',
    }),
  ],
})