package com.chronocloud.chronoflow.common.storage;

import com.aliyun.sdk.service.oss2.exceptions.ServiceException;
import com.aliyun.sdk.service.oss2.models.DeleteObjectRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Deletes one queued object; a missing object counts as already deleted. */
public final class ObjectDeletion {
    private static final Logger log = LoggerFactory.getLogger(ObjectDeletion.class);

    private ObjectDeletion() {}

    public static boolean delete(ObjectStore storage, String key) {
        try (var client = storage.storageClient()) {
            client.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(key).build());
            return true;
        } catch (ServiceException exception) {
            if (exception.statusCode() == 404 || "NoSuchKey".equals(exception.errorCode())) return true;
            log.warn("Object cleanup failed ({}); retry scheduled", exception.getClass().getSimpleName());
            return false;
        } catch (Exception exception) {
            log.warn("Object cleanup failed ({}); retry scheduled", exception.getClass().getSimpleName());
            return false;
        }
    }
}
