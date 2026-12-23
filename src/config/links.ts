export type LinkItem = {
  name: string;
  url: string;
  desc?: string;
  icon?: 'github' | 'bilibili' | 'twitter' | 'mail' | 'link';
};

/** 我的常用链接 */
export const socialLinks: LinkItem[] = [
  {
    name: 'GitHub',
    url: 'https://github.com/liuguangling158',
    desc: '代码与开源',
    icon: 'github',
  },
  {
    name: '语雀知识库',
    url: 'https://www.yuque.com/liuguangling-fuwoy/mh92nr/bt9rh5543skw7u5m#8c8a5864',
    desc: '运维学习笔记',
  },
];

/** 友链 / 收藏站点 */
export const friendLinks: LinkItem[] = [
,
];
