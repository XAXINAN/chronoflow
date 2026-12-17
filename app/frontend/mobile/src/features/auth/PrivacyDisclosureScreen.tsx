import React from 'react';
import { Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';

type Disclosure = { title: string; information: string; purpose: string; scenario: string };

const collected: Disclosure[] = [
  { title: '手机号、验证码与密码', information: '手机号；本次短信验证码；你设置的登录密码', purpose: '创建账号、验证登录身份和账号安全', scenario: '你使用短信或密码登录、设置密码时。验证码短时有效；密码以不可逆摘要保存。' },
  { title: '账号资料', information: '账号 ID、注册时间；你主动绑定的邮箱地址', purpose: '识别账号、同步内容、邮箱绑定和账号联系', scenario: '登录后使用账号服务；邮箱仅在你主动绑定时处理。' },
  { title: '日程与待办', information: '标题、时间、备注、重复规则、提醒设置、跳过日期、待办标题和完成状态', purpose: '创建、展示、编辑、同步和删除日程及待办', scenario: '你主动创建或管理日程、待办时。' },
  { title: '智能快速录入', information: '主动输入的文字、所选图片和文件；语音输入时采集的声音和转换文字', purpose: '识别日程或待办草稿并添加附件', scenario: '仅在你主动使用快速录入时；语音功能按需申请权限，由设备语音服务转换。' },
  { title: '顶部任务条', information: '日程和待办的标题、时间、组织名称、完成状态；仅在本机保存的任务条快照；当前前台应用包名（用于判断桌面或其他应用）', purpose: '在桌面、通知栏和锁屏展示任务摘要，并判断使用完整胶囊还是紧凑细条', scenario: '仅在你主动开启顶部任务条并授予悬浮窗、通知或使用情况访问后。前台应用信息只在本机判断，不上传；关闭开关会停止服务并清理任务条快照。' },
  { title: '地图地点', information: '你输入的搜索词、主动选择的地点名称和坐标；授权后获取的设备位置', purpose: '地图展示、地点搜索和保存日程地点', scenario: '你使用地点搜索或地图选点时；设备位置仅在打开地图并授权定位后获取，拒绝定位仍可手动选点。' },
  { title: '可选实名认证', information: '真实姓名、身份证号码、认证订单及状态、认证设备环境信息；认证流程可能处理人脸图像/视频', purpose: '身份核验和防止冒用', scenario: '仅在你主动发起实名认证并明确同意后处理；拒绝不影响日历、待办等基本功能。' },
  { title: '服务运行与安全日志', information: '请求时间、网络地址、接口路径、错误和安全事件记录', purpose: '维持服务、排查故障和防止滥用', scenario: '使用网络服务时由服务器和网络设施产生。' },
];

const shared: Disclosure[] = [
  { title: '阿里云百炼模型服务', information: '你主动提交识别的文字、图片，以及文件中提取的文字或转换后的页面图片', purpose: '生成日程或待办草稿', scenario: '仅在你主动点击识别时。' },
  { title: '设备语音识别服务', information: '语音输入时通过麦克风采集的声音', purpose: '转换为可编辑文字', scenario: '仅在主动使用语音输入并授权时；服务和联网情况取决于设备。' },
  { title: '高德地图 JS API（北京高德图强科技有限公司）', information: '地图请求、搜索词、地图中心点，以及你选择的地点名称和坐标；授权后用于定位的设备坐标', purpose: '展示地图、搜索地点和地理编码', scenario: '仅在你主动使用地图或地点搜索时。' },
  { title: '阿里云短信服务（阿里云计算有限公司）', information: '手机号及发送验证码所需参数', purpose: '发送登录验证码', scenario: '仅在你主动请求短信验证码时。' },
  { title: '阿里云邮件推送（阿里云计算有限公司）', information: '邮箱地址和验证码邮件所需内容', purpose: '发送可选邮箱绑定验证码', scenario: '仅在你主动绑定邮箱并请求验证码时。' },
  { title: '阿里云智能核身（阿里云计算有限公司）', information: '姓名、身份证号码和认证所需的设备环境信息；认证过程中可能处理人脸图像/视频', purpose: '完成可选的实名认证和活体核验', scenario: '仅在你主动发起实名认证并明确同意后处理；拒绝不影响日历、待办等基本功能。' },
];

export function PrivacyDisclosureScreen({ kind }: { kind: 'collected' | 'shared' }) {
  const items = kind === 'collected' ? collected : shared;
  return (
    <View style={styles.disclosureContent}>
      <Text style={styles.disclosureIntro}>{kind === 'collected' ? '以下清单说明时纪流实际处理的个人信息种类、用途和使用场景。' : '以下清单说明时纪流在你主动使用相应功能时向第三方提供的信息。我们不出售个人信息。'}</Text>
      {items.map(item => (
        <View key={item.title} style={styles.disclosureCard}>
          <Text style={styles.disclosureTitle}>{item.title}</Text>
          <Text style={styles.disclosureLabel}>信息类型</Text><Text style={styles.disclosureText}>{item.information}</Text>
          <Text style={styles.disclosureLabel}>使用目的</Text><Text style={styles.disclosureText}>{item.purpose}</Text>
          <Text style={styles.disclosureLabel}>适用场景</Text><Text style={styles.disclosureText}>{item.scenario}</Text>
        </View>
      ))}
    </View>
  );
}
