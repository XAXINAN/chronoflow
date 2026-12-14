import MlkitOcr from 'rn-mlkit-ocr';

/**
 * 端侧中文 OCR。返回去空白后的文字；未识别到内容返回空串。
 *
 * 注意：`rn-mlkit-ocr` 需要在 app.json 配置插件并重新 prebuild，Expo Go 不可用；
 * 首次接入请在 dev client / release 包中验证中文模型可正常加载（含 R8/混淆环境）。
 */
export async function recognizeImageText(uri: string): Promise<string> {
  const result = await MlkitOcr.recognizeText(uri, 'chinese');
  return (result?.text ?? '').trim();
}
