export type TaskBarDeviceInfo = {
  manufacturer?: string;
  brand?: string;
  model?: string;
};

export type TaskBarDeviceGuide = {
  key: string;
  brand: string;
  aliases: readonly string[];
  steps: readonly string[];
};

export const TASK_BAR_DEVICE_GUIDES: readonly TaskBarDeviceGuide[] = [
  {
    key: 'huawei',
    brand: '华为 / 荣耀',
    aliases: ['huawei', 'honor', 'hihonor', 'harmony'],
    steps: [
      '设置 → 应用和服务 → 应用启动管理 → 时纪流：关闭「自动管理」，打开自启动、关联启动、后台活动。',
      '设置 → 电池 → 耗电管理 → 时纪流：允许后台活动，关闭省电限制。',
      '最近任务中下拉或点锁定图标，避免一键清理；省电模式/超级省电下系统仍可能限制后台。',
    ],
  },
  {
    key: 'xiaomi',
    brand: '小米 / Redmi / POCO',
    aliases: ['xiaomi', 'redmi', 'poco', 'blackshark', 'black shark'],
    steps: [
      '设置 → 应用设置 → 应用管理 → 时纪流：打开「自启动」。',
      '省电策略选择「无限制」；其他权限中允许「后台弹出界面」和「显示悬浮窗」。',
      '最近任务中下拉锁定；安全中心清理时不要一键结束全部后台。',
    ],
  },
  {
    key: 'oppo',
    brand: 'OPPO / 一加 / realme',
    aliases: ['oppo', 'oneplus', 'realme', 'oplus', 'coloros'],
    steps: [
      '设置 → 应用 → 应用管理 → 时纪流 → 耗电管理：允许自启动、允许前台服务、允许后台运行。',
      '电池 → 更多设置/省电优化 → 时纪流：设为不优化或不限制。',
      '最近任务中锁定；关闭「睡眠待机优化」或省电模式对该应用的限制。',
    ],
  },
  {
    key: 'vivo',
    brand: 'vivo / iQOO',
    aliases: ['vivo', 'iqoo', 'originos', 'funtouch'],
    steps: [
      '设置 → 应用与权限 → 应用管理 → 时纪流：允许自启动、关联启动和后台高耗电。',
      '设置 → 电池 → 后台耗电管理 → 时纪流：允许后台运行（不同系统版本入口略有差异）。',
      'i管家 → 应用管理 → 自启动管理：允许时纪流；最近任务中锁定。',
    ],
  },
  {
    key: 'samsung',
    brand: '三星',
    aliases: ['samsung', 'galaxy'],
    steps: [
      '设置 → 应用程序 → 时纪流 → 电池：选择「不受限制」。',
      '设备维护 → 电池 → 后台使用限制：把时纪流加入「从不休眠的应用」。',
      '应用权限中允许悬浮窗和通知；省电模式可能限制后台。',
    ],
  },
  {
    key: 'meizu',
    brand: '魅族',
    aliases: ['meizu', 'flyme'],
    steps: [
      '设置 → 应用管理 → 时纪流 → 权限管理：允许后台运行、自启动。',
      '手机管家 → 权限管理 → 后台管理/自启动：允许时纪流。',
      '电池管理中关闭对时纪流的省电限制；最近任务中锁定。',
    ],
  },
  {
    key: 'lenovo-moto',
    brand: '联想 / 摩托罗拉',
    aliases: ['lenovo', 'motorola', 'moto', 'zui'],
    steps: [
      '设置 → 应用 → 时纪流 → 电池：选择「不限制」或关闭电池优化。',
      '设置 → 电池 → 电池优化 → 所有应用 → 时纪流：不优化（原生摩托罗拉通常在此处）。',
      '允许悬浮窗和通知；如有自启动/后台管理开关一并允许。',
    ],
  },
  {
    key: 'asus',
    brand: '华硕 / ROG',
    aliases: ['asus', 'rog', 'zenfone'],
    steps: [
      '设置 → 应用 → 时纪流 → 电池：设为无限制。',
      '手机管家 → 自启动管理/后台管理：允许时纪流。',
      '应用权限中允许悬浮窗和通知；游戏模式可能限制后台，需加入白名单。',
    ],
  },
  {
    key: 'zte-nubia',
    brand: '中兴 / 努比亚 / 红魔',
    aliases: ['zte', 'nubia', 'redmagic', 'red magic'],
    steps: [
      '设置 → 应用管理 → 时纪流 → 电池/省电管理：选择不限制。',
      '手机管家/安全中心 → 自启动管理、后台运行：允许时纪流。',
      '最近任务中锁定；关闭省电模式。',
    ],
  },
  {
    key: 'transsion',
    brand: '传音 TECNO / Infinix / itel',
    aliases: ['tecno', 'infinix', 'itel', 'transsion'],
    steps: [
      '设置 → 应用管理 → 时纪流 → 电池/省电管理：允许后台运行，关闭电池优化。',
      '手机管家 → 自启动/后台管理：允许时纪流。',
      '最近任务中锁定；部分系统需要允许「后台弹出界面」。',
    ],
  },
  {
    key: 'pixel-native',
    brand: 'Pixel / Nothing / 原生 Android',
    aliases: ['google', 'pixel', 'nothing'],
    steps: [
      '设置 → 应用 → 时纪流 → 电池：选择「不受限制」。',
      '应用权限中允许悬浮窗和通知；Android 13+ 还需允许通知。',
      '部分原生系统可在最近任务中锁定应用；开启省电模式时可能延迟后台。',
    ],
  },
  {
    key: 'sony-nokia',
    brand: '索尼 / 诺基亚（HMD）',
    aliases: ['sony', 'nokia', 'hmd', 'fairphone'],
    steps: [
      '设置 → 应用 → 时纪流 → 电池：选择「不受限制」或关闭电池优化。',
      '允许悬浮窗和通知；在应用权限或系统管家中允许自启动/后台运行。',
      '如找不到对应菜单，在系统设置搜索「自启动」「后台运行」「电池优化」「悬浮窗」。',
    ],
  },
] as const;

export const OTHER_ANDROID_GUIDE: TaskBarDeviceGuide = {
  key: 'other',
  brand: '其他 Android 机型',
  aliases: [],
  steps: [
    '设置 → 应用 → 时纪流 → 电池：选择「不受限制」或关闭电池优化。',
    '允许悬浮窗和通知；如果系统有自启动、关联启动、后台运行开关，一并允许。',
    '可在最近任务中尝试锁定；也可以在系统设置搜索「自启动」「后台运行」「电池优化」「悬浮窗」。',
  ],
};

export function identifyTaskBarDevice(info: TaskBarDeviceInfo = {}): TaskBarDeviceGuide {
  const haystack = [info.manufacturer, info.brand, info.model]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join(' ')
    .toLowerCase();
  if (!haystack) return OTHER_ANDROID_GUIDE;
  return TASK_BAR_DEVICE_GUIDES.find(guide => guide.aliases.some(alias => haystack.includes(alias)))
    ?? OTHER_ANDROID_GUIDE;
}

export function orderedTaskBarDeviceGuides(current: TaskBarDeviceGuide): TaskBarDeviceGuide[] {
  const rest = TASK_BAR_DEVICE_GUIDES.filter(guide => guide.key !== current.key);
  if (current.key === OTHER_ANDROID_GUIDE.key) return [...rest, OTHER_ANDROID_GUIDE];
  return [current, ...rest, OTHER_ANDROID_GUIDE];
}

export function taskBarDeviceStepsText(guide: TaskBarDeviceGuide): string {
  return guide.steps.join(' ');
}
