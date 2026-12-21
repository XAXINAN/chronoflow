import { baseStyles } from './baseStyles';
import { calendarStyles } from './calendarStyles';
import { todoStyles } from './todoStyles';
import { profileStyles } from './profileStyles';
import { formStyles } from './formStyles';

// 兼容旧调用：按领域拆分后的样式统一出口。features 可逐步改为直接导入自己的样式模块。
export const styles = {
  ...baseStyles,
  ...calendarStyles,
  ...todoStyles,
  ...profileStyles,
  ...formStyles,
};
