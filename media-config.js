/* 家庭相册媒体来源配置
 *
 * 照片和视频只保存在家里的电脑上（D:\FamilyAlbum\private\media），不上传到公网。
 *
 * 打开方式：家里 WiFi 下直接访问 https://<家里电脑IP>:8788/
 *   网页和照片都由家里电脑提供，完全同源，不需要任何额外设置。
 *   首次会提示证书不受信任（家里自签的），点「高级」→「继续访问」即可；
 *   想彻底不弹提示，把 D:\FamilyAlbum\private\cert.pem 安装到
 *   「受信任的根证书颁发机构」。
 *
 * GitHub Pages 上那份只有界面代码，没有任何照片视频。
 * IP 变了怎么办：在电脑上重新运行「启动家庭相册.bat」，窗口会打印新地址。
 */
window.ALBUM_MEDIA = {
  // 家里电脑的内网地址 + 随机访问前缀（由 D:\FamilyAlbum\private\server.py 启动时打印）
  DEFAULT_BASE: 'https://192.168.31.74:8788/m/3l8CzjMpNEIeXLCU',
  // 本机打开时的备用地址（同一台电脑，走回环更快）
  LOOPBACK_BASE: 'https://127.0.0.1:8788/m/3l8CzjMpNEIeXLCU',
  // 随机访问前缀里的 token；从内网服务打开网页时会自动拼成同源地址
  TOKEN: '3l8CzjMpNEIeXLCU',
  PORT: 8788,
  STORAGE_KEY: 'albumMediaBase',
  HEALTH_TIMEOUT: 4000,
};