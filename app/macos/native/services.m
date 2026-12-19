#import <AppKit/AppKit.h>
#import <node_api.h>
#import <UserNotifications/UserNotifications.h>

// Der Dienst arbeitet nur auf dem übergebenen Pasteboard. Dokumente werden erst nach dem Modellstart gelesen.
static NSMutableArray *jobs;
static id provider;
@interface PDService : NSObject
@end
@implementation PDService
- (void)processSelection:(NSPasteboard *)board userData:(NSString *)action error:(NSString **)error {
    if (![@[@"quick",@"alias",@"redact",@"text",@"edit"] containsObject:action] || jobs.count >= 32) {
        *error = NSLocalizedString(@"Unavailable", nil);
        return;
    }
    NSArray *urls = [board readObjectsForClasses:@[[NSURL class]] options:@{NSPasteboardURLReadingFileURLsOnlyKey:@YES}];
    NSMutableArray *paths = [NSMutableArray array];
    for (NSURL *url in urls) {
        if (!url.fileURL || !url.path.isAbsolutePath || url.host.length > 0) {
            *error = NSLocalizedString(@"Unavailable", nil);
            return;
        }
        [paths addObject:url.path];
    }
    if (!paths.count) {
        NSArray *legacy = [board propertyListForType:@"NSFilenamesPboardType"];
        if ([legacy isKindOfClass:NSArray.class])
            for (id p in legacy) {
                if (![p isKindOfClass:NSString.class] || ![p isAbsolutePath]) {
                    *error = NSLocalizedString(@"Unavailable", nil);
                    return;
                }
                [paths addObject:p];
            }
    }
    if (!paths.count) { *error = NSLocalizedString(@"Unavailable",nil); return; }
    [jobs addObject:@{@"id":NSUUID.UUID.UUIDString, @"action":action, @"paths":paths}];
}
@end
static napi_value next(napi_env env, napi_callback_info info) {
    napi_value value;
    if (jobs.count) {
        NSData *data = [NSJSONSerialization dataWithJSONObject:jobs.firstObject options:0 error:nil];
        napi_create_string_utf8(env, data.bytes, data.length, &value);
        [jobs removeObjectAtIndex:0];
    } else napi_get_null(env,&value);
    return value;
}
static napi_value copyFiles(napi_env env, napi_callback_info info) {
    napi_value arg,result;
    size_t count=1;
    napi_get_cb_info(env,info,&count,&arg,NULL,NULL);
    uint32_t length=0;
    napi_get_array_length(env,arg,&length);
    NSMutableArray *urls=[NSMutableArray array];
    for (uint32_t i=0;i<length;i++){
        napi_value path;
        napi_get_element(env,arg,i,&path);
        char bytes[PATH_MAX+1]; size_t size=0;
        if(napi_get_value_string_utf8(env,path,bytes,sizeof(bytes),&size)!=napi_ok || !size || size>=PATH_MAX) break;
        [urls addObject:[NSURL fileURLWithPath:[NSString stringWithUTF8String:bytes]]];
    }
    BOOL ok=NO;
    if (length && urls.count==length) {
        NSPasteboard *p=NSPasteboard.generalPasteboard;
        [p clearContents]; ok=[p writeObjects:urls];
    }
    napi_get_boolean(env,ok,&result);
    return result;
}
static NSInteger status=-1;
static void refresh(void) {
    [UNUserNotificationCenter.currentNotificationCenter getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s){
        dispatch_async(dispatch_get_main_queue(), ^{status=s.authorizationStatus;});
    }];
}
static napi_value notifications(napi_env env,napi_callback_info info){
    napi_value value;
    napi_create_int32(env,(int)status,&value);
    refresh();
    return value;
}
static napi_value init(napi_env env,napi_value exports) {
    jobs=[NSMutableArray array];
    refresh();
    provider=[PDService new];
    NSApp.servicesProvider=provider;
    NSRegisterServicesProvider(provider,@"PseudoDoc");
    napi_property_descriptor methods[]={
        {"notifications",NULL,notifications,NULL,NULL,NULL,napi_default,NULL},
        {"next",NULL,next,NULL,NULL,NULL,napi_default,NULL},
        {"copyFiles",NULL,copyFiles,NULL,NULL,NULL,napi_default,NULL}
    };
    napi_define_properties(env,exports,3,methods);
    return exports;
}
NAPI_MODULE(services,init)
